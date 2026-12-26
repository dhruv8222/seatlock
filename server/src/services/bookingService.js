const crypto = require('crypto');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Seat = require('../models/Seat');
const { AppError } = require('../middlewares/errorHandler');
const { publishSeats, publishActivity } = require('../realtime/broadcast');
const { markForRefund } = require('./refundService');
const env = require('../config/env');
const { generateTicketCode } = require('../utils/ticketCode');
const { viewerOf, findEventFor } = require('./eventAccess');
const { assertEligible } = require('./eligibility');

// The event of MY booking. Bookings are always found by owner first, so
// this populate may skip the university filter (see universityScoped.js).
const EVENT_SUMMARY = {
  path: 'event',
  select: 'title venue startsAt status category coverImageUrl',
  options: { allUniversities: true },
};

const HOLDS_EXPIRED_MESSAGE =
  'One or more of your holds expired, so nothing was booked. Please choose your seats again.';
const AMOUNT_MISMATCH_MESSAGE = 'The amount paid did not match this booking, so nothing was booked.';
const REFUND_NOTE = ' Your payment will be refunded.';

const INACTIVE_MESSAGES = {
  expired: 'This booking has expired, so nothing was booked. Please choose your seats again.',
  cancelled: 'This booking was cancelled because its seats changed. Please check out again.',
};

// What the client sees. Expects booking.event to be populated.
function toBookingView(booking, now = new Date()) {
  // A pending booking past its time counts as expired before cleanup runs.
  const isExpired = booking.status === 'pending' && booking.expiresAt <= now;
  const event = booking.event?.title ? booking.event : null; // null if deleted

  const view = {
    id: booking._id,
    status: isExpired ? 'expired' : booking.status,
    event: event && {
      id: event._id,
      title: event.title,
      venue: event.venue,
      startsAt: event.startsAt,
      // Tickets show the cover, and "Event cancelled" when it was.
      status: event.status,
      category: event.category,
      coverImageUrl: event.coverImageUrl ?? null,
    },
    seatLabels: booking.seatLabels,
    amountPaise: booking.amountPaise,
    createdAt: booking.createdAt,
    confirmedAt: booking.confirmedAt,
    checkedInAt: booking.checkedInAt,
    cancelledAt: booking.cancelledAt,
  };
  // Only the owner ever gets this view, so the code is safe to include.
  if (view.status === 'confirmed') view.ticketCode = booking.ticketCode;
  if (view.status === 'pending') view.expiresInMs = booking.expiresAt - now;
  return view;
}

async function populateView(booking) {
  await booking.populate(EVENT_SUMMARY);
  return toBookingView(booking);
}

function sameSeats(a, b) {
  const x = a.map(String).sort();
  const y = b.map(String).sort();
  return x.length === y.length && x.every((id, i) => id === y[i]);
}

// ---- Checkout ----

// Two checkouts at the same moment both try to insert a pending booking.
// The unique index makes one conflict, MongoDB retries its transaction,
// and the retry finds and returns the other one's booking.
async function checkout(user, eventId, seatIds) {
  const userId = user._id;
  let result;
  await mongoose.connection.transaction(async (session) => {
    const event = await findEventFor(viewerOf(user), eventId, 'book', session);
    if (event.startsAt <= new Date()) throw new AppError(409, 'This event has already started');
    // Again at checkout: registration may have closed since the hold.
    await assertEligible(event, user, session);

    // Every seat must be in this event, held by me and not expired.
    // We only read the seats: checkout never extends a hold.
    const now = new Date();
    const seats = await Seat.find({
      _id: { $in: seatIds },
      event: eventId,
      status: 'held',
      heldBy: userId,
      holdExpiresAt: { $gt: now },
    })
      .sort({ row: 1, number: 1 })
      .session(session);

    if (seats.length !== seatIds.length) {
      const mine = new Set(seats.map((seat) => String(seat._id)));
      const others = await Seat.find({
        _id: { $in: seatIds.filter((id) => !mine.has(String(id))) },
        event: eventId,
      }).session(session);
      const labels = others.map((seat) => seat.label).join(', ');
      throw new AppError(
        409,
        labels
          ? `You are not holding ${labels}. Please hold your seats again.`
          : 'Some of those seats are not in this event'
      );
    }

    const existing = await Booking.findOne({ user: userId, event: eventId, status: 'pending' })
      .session(session);

    // Same seats again: return the booking we already made.
    if (existing && existing.expiresAt > now && sameSeats(existing.seats, seatIds)) {
      result = { booking: existing, created: false };
      return;
    }
    // Different seats: the old pending booking is replaced.
    if (existing) {
      existing.status = existing.expiresAt <= now ? 'expired' : 'cancelled';
      await existing.save({ session });
    }

    const booking = new Booking({
      user: userId,
      event: eventId,
      seats: seats.map((seat) => seat._id),
      seatLabels: seats.map((seat) => seat.label),
      // Calculated here from the event. The client never sends a price.
      amountPaise: event.pricePaise * seats.length,
      expiresAt: new Date(Math.min(...seats.map((seat) => seat.holdExpiresAt))),
    });
    await booking.save({ session });
    // A free booking has no payment at all: it is confirmed with /reserve.
    if (booking.amountPaise === 0) {
      result = { booking, created: true };
      return;
    }
    // A Razorpay order is created later, when the user clicks Pay.
    const provider = env.paymentProvider;
    await Payment.create(
      [
        {
          booking: booking._id,
          amountPaise: booking.amountPaise,
          provider,
          orderId: provider === 'simulated' ? `sim_order_${crypto.randomUUID()}` : undefined,
        },
      ],
      { session }
    );
    result = { booking, created: true };
  });

  // Committed: a new booking shows up in the organizer's "recent bookings".
  if (result.created) publishActivity(eventId);
  return { booking: await populateView(result.booking), created: result.created };
}

// ---- Confirming (paid and free) ----

// The one step that turns held seats into a booking. Runs inside the
// caller's transaction. Re-checks every hold: if any seat no longer matches,
// fewer seats are updated and it returns false. The caller then throws,
// which undoes the seats that were updated: all or nothing.
async function bookHeldSeats(booking, session) {
  const now = new Date();
  const seats = await Seat.updateMany(
    {
      _id: { $in: booking.seats },
      event: booking.event,
      status: 'held',
      heldBy: booking.user,
      holdExpiresAt: { $gt: now },
    },
    {
      $set: { status: 'booked', booking: booking._id, bookedBy: booking.user },
      $unset: { heldBy: 1, holdExpiresAt: 1 },
    },
    { session }
  );
  if (seats.modifiedCount !== booking.seats.length) return false;

  booking.status = 'confirmed';
  booking.confirmedAt = now;
  booking.ticketCode = generateTicketCode();
  await booking.save({ session });
  return true;
}

// ---- Payment ----

// Confirms a paid order. Called by the simulated pay route, the Razorpay
// verify route and the Razorpay webhook, so it must be safe to call more
// than once and at the same time. `paid` is what the provider says was paid.
async function confirmPayment(orderId, paymentId, paid) {
  let booking;
  let payment;
  let holdsExpired = false;
  let refundMessage = null; // set when money arrived but can't be used
  let confirmedNow = false; // false when it was already paid before

  try {
    // All or nothing: seats, payment and booking change together.
    // MongoDB may run this again after a conflict, so it starts fresh.
    await mongoose.connection.transaction(async (session) => {
      holdsExpired = false;
      refundMessage = null;
      confirmedNow = false;
      payment = await Payment.findOne({ orderId }).session(session);
      if (!payment) throw new AppError(404, 'Payment not found');

      booking = await Booking.findById(payment.booking).session(session);
      if (booking.status === 'confirmed') return; // paid already: same booking
      if (payment.status !== 'created' && payment.status !== 'failed') {
        throw new AppError(409, 'This payment was already processed');
      }

      // Never trust the amount: compare what was paid with what we saved.
      if (paid.amountPaise !== payment.amountPaise || paid.currency !== payment.currency) {
        refundMessage = AMOUNT_MISMATCH_MESSAGE;
        throw new AppError(409, AMOUNT_MISMATCH_MESSAGE + REFUND_NOTE);
      }
      if (booking.status !== 'pending') {
        refundMessage = INACTIVE_MESSAGES[booking.status];
        throw new AppError(409, refundMessage + REFUND_NOTE);
      }

      const updated = await Payment.updateOne(
        { _id: payment._id, status: { $in: ['created', 'failed'] } },
        { $set: { status: 'paid', paymentId } },
        { session }
      );
      if (updated.modifiedCount !== 1) throw new AppError(409, 'This payment was already processed');

      // Throwing here also undoes the payment update above.
      if (!(await bookHeldSeats(booking, session))) {
        holdsExpired = true;
        refundMessage = HOLDS_EXPIRED_MESSAGE;
        throw new AppError(409, HOLDS_EXPIRED_MESSAGE + REFUND_NOTE);
      }
      confirmedNow = true;
    });
  } catch (err) {
    // The transaction was rolled back. These run on their own, after it.
    if (holdsExpired) {
      await Booking.updateOne({ _id: booking._id, status: 'pending' }, { status: 'expired' });
    }
    // Money arrived for nothing: record it and refund it (only once).
    if (refundMessage && (await markForRefund(payment._id, paymentId))) publishActivity(booking.event);
    throw err;
  }

  // Committed. Tell everyone watching that these seats are now booked.
  if (confirmedNow) await publishSeats(booking.event, booking.seats);
  return populateView(booking);
}

// ---- Free bookings ----

const FREE_MESSAGE = 'This booking is free, so there is nothing to pay. Reserve your seats instead.';

// Confirms a free booking: the same all-or-nothing step as a payment, with
// no Payment and no provider. Safe to call twice or at the same time: the
// second call finds the booking confirmed and returns it.
async function reserveFreeBooking(bookingId, userId) {
  let booking;
  let holdsExpired = false;
  let confirmedNow = false;
  try {
    await mongoose.connection.transaction(async (session) => {
      holdsExpired = false;
      confirmedNow = false;
      booking = await Booking.findOne({ _id: bookingId, user: userId }).session(session);
      if (!booking) throw new AppError(404, 'Booking not found');
      if (booking.amountPaise !== 0) throw new AppError(409, 'This booking has to be paid for');
      if (booking.status === 'confirmed') return; // reserved already: same booking
      if (booking.status !== 'pending') throw new AppError(409, INACTIVE_MESSAGES[booking.status]);

      if (!(await bookHeldSeats(booking, session))) {
        holdsExpired = true;
        throw new AppError(409, HOLDS_EXPIRED_MESSAGE);
      }
      confirmedNow = true;
    });
  } catch (err) {
    // Rolled back: nothing was booked. Mark it so it can't be tried again.
    if (holdsExpired) await Booking.updateOne({ _id: booking._id, status: 'pending' }, { status: 'expired' });
    throw err;
  }

  // Committed. Same message as a paid booking: these seats are now booked.
  if (confirmedNow) await publishSeats(booking.event, booking.seats);
  return populateView(booking);
}

// A user gives back a confirmed FREE booking before the event starts.
// Paid bookings would need a refund, so they can't be cancelled yet.
async function cancelFreeBooking(bookingId, userId) {
  let booking;
  let cancelledNow = false;
  await mongoose.connection.transaction(async (session) => {
    cancelledNow = false;
    booking = await Booking.findOne({ _id: bookingId, user: userId }).populate(EVENT_SUMMARY).session(session);
    if (!booking) throw new AppError(404, 'Booking not found');
    if (booking.amountPaise !== 0) throw new AppError(409, "Paid bookings can't be cancelled yet");
    if (booking.status === 'cancelled' && booking.cancelledAt) return; // cancelled already
    if (booking.status !== 'confirmed') throw new AppError(409, 'Only a confirmed booking can be cancelled');
    if (booking.checkedInAt) throw new AppError(409, 'This ticket was already used at check-in');
    if (booking.event.startsAt <= new Date()) throw new AppError(409, 'This event has already started');

    // The filter repeats the checks, so a check-in at the same moment and
    // this cancel can't both succeed: whichever writes second conflicts.
    const updated = await Booking.updateOne(
      { _id: booking._id, status: 'confirmed', checkedInAt: { $exists: false } },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { session }
    );
    if (updated.modifiedCount !== 1) throw new AppError(409, 'This booking just changed. Please reload.');

    await Seat.updateMany(
      { _id: { $in: booking.seats }, status: 'booked', booking: booking._id },
      { $set: { status: 'available' }, $unset: { booking: 1, bookedBy: 1 } },
      { session }
    );
    cancelledNow = true;
  });

  // Committed: the seat map shows the seats as free, the dashboard refreshes.
  const eventId = booking.event._id;
  if (cancelledNow) {
    await publishSeats(eventId, booking.seats);
    publishActivity(eventId);
  }
  return populateView(await Booking.findById(booking._id));
}

// Simulated payment: tests, CI, and running without Razorpay keys.
async function simulatePayment(bookingId, userId, outcome) {
  // Including user in the query means other people's bookings are "not found".
  const booking = await Booking.findOne({ _id: bookingId, user: userId });
  if (!booking) throw new AppError(404, 'Booking not found');
  if (booking.amountPaise === 0) throw new AppError(409, FREE_MESSAGE);
  const payment = await Payment.findOne({ booking: booking._id });
  // A Razorpay booking can only be paid through Razorpay, with a signature.
  if (payment.provider !== 'simulated') throw new AppError(404, 'Route not found');

  if (outcome === 'failure') {
    if (booking.status === 'confirmed') throw new AppError(409, 'This booking is already paid');
    if (booking.status !== 'pending') throw new AppError(409, INACTIVE_MESSAGES[booking.status]);
    // created or failed -> failed. A paid payment never matches.
    await Payment.updateOne(
      { _id: payment._id, status: { $in: ['created', 'failed'] } },
      { status: 'failed' }
    );
    throw new AppError(402, 'Simulated payment failed. Your seats are still held, so you can try again.');
  }

  return confirmPayment(payment.orderId, `sim_pay_${crypto.randomUUID()}`, {
    amountPaise: payment.amountPaise,
    currency: payment.currency,
  });
}

// ---- Reading ----

async function getMyBookings(userId) {
  // A replaced pending booking is hidden; one the user cancelled is shown.
  const bookings = await Booking.find({
    user: userId,
    $or: [{ status: { $ne: 'cancelled' } }, { cancelledAt: { $exists: true } }],
  })
    .sort({ createdAt: -1 })
    .populate(EVENT_SUMMARY);
  const now = new Date();
  return bookings.map((booking) => toBookingView(booking, now));
}

async function getBooking(bookingId, userId) {
  let booking = await Booking.findOne({ _id: bookingId, user: userId });
  if (!booking) throw new AppError(404, 'Booking not found');

  // Confirmed before stage 6, so no code yet. The filter means two tabs
  // opening it at once can't save two different codes.
  if (booking.status === 'confirmed' && !booking.ticketCode) {
    await Booking.updateOne({ _id: booking._id, ticketCode: { $exists: false } }, { ticketCode: generateTicketCode() });
    booking = await Booking.findById(booking._id);
  }
  return populateView(booking);
}

module.exports = {
  INACTIVE_MESSAGES,
  FREE_MESSAGE,
  checkout,
  confirmPayment,
  reserveFreeBooking,
  cancelFreeBooking,
  simulatePayment,
  getMyBookings,
  getBooking,
};
