const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Event = require('../models/Event');
const Seat = require('../models/Seat');
const { AppError } = require('../middlewares/errorHandler');
const { publishSeats } = require('../realtime/broadcast');
const { viewerOf, findEventFor } = require('./eventAccess');
const { assertEligible } = require('./eligibility');

const HOLD_MS = 5 * 60 * 1000;

const limitMessage = (limit) => `You can have at most ${limit} ${limit === 1 ? 'seat' : 'seats'} for this event`;

// ---- Seat map ----

// What the client may see. heldBy is never sent, only whether it is you.
function toSeatView(seat, userId, now) {
  // An expired hold counts as available even before the cleanup job runs.
  const isHeld = seat.status === 'held' && seat.holdExpiresAt > now;
  const heldByMe = isHeld && Boolean(userId) && seat.heldBy.equals(userId);

  const view = {
    id: seat._id,
    label: seat.label,
    row: seat.row,
    number: seat.number,
    status: seat.status === 'held' && !isHeld ? 'available' : seat.status,
    heldByMe,
  };
  // Time left, not a timestamp, so a wrong clock in the browser doesn't matter.
  if (heldByMe) view.expiresInMs = seat.holdExpiresAt - now;
  return view;
}

// viewer.user is null for visitors who are not logged in.
async function getSeatMap(eventId, viewer) {
  await findEventFor(viewer, eventId, 'view'); // 404 for another university
  const userId = viewer.user?._id;

  const seats = await Seat.find({ event: eventId }).sort({ row: 1, number: 1 });
  const now = new Date();
  return seats.map((seat) => toSeatView(seat, userId, now));
}

// ---- Hold and release ----

// My seats in this event: the ones I hold now plus the ones I have booked.
// One query: when a seat goes from held to booked it matches either way,
// so it can't slip between two separate counts.
function countMySeats(eventId, userId) {
  return Seat.countDocuments({
    event: eventId,
    $or: [
      { status: 'held', heldBy: userId, holdExpiresAt: { $gt: new Date() } },
      { status: 'booked', bookedBy: userId },
    ],
  });
}

async function holdSeat(eventId, seatId, user) {
  const userId = user._id;
  // My university, published, not cancelled. Then: may I register?
  const event = await findEventFor(viewerOf(user), eventId, 'hold');
  if (event.startsAt <= new Date()) throw new AppError(409, 'This event has already started');
  await assertEligible(event, user); // 403 with the reason

  const limit = event.maxSeatsPerUser ?? 6; // events made before the limit existed
  if ((await countMySeats(eventId, userId)) >= limit) {
    throw new AppError(409, limitMessage(limit));
  }

  // The check and the update are ONE atomic step on one document, so if many
  // users ask for the same seat, only the first still matches this filter.
  const now = new Date();
  const seat = await Seat.findOneAndUpdate(
    {
      _id: seatId,
      event: eventId,
      $or: [{ status: 'available' }, { status: 'held', holdExpiresAt: { $lte: now } }],
    },
    {
      $set: {
        status: 'held',
        heldBy: userId,
        holdExpiresAt: new Date(now.getTime() + HOLD_MS),
      },
    },
    { returnDocument: 'after' }
  );

  if (!seat) {
    const existing = await Seat.findOne({ _id: seatId, event: eventId });
    if (!existing) throw new AppError(404, 'Seat not found');
    throw new AppError(409, `Seat ${existing.label} was just taken`);
  }

  // Parallel requests for different seats can all pass the first count.
  // So count again after claiming: whoever claims last sees every earlier
  // claim and undoes its own. In a burst, every request may back off (they
  // all claim before any re-counts): safe, and the user just taps again.
  if ((await countMySeats(eventId, userId)) > limit) {
    await undoHold(seat);
    // Someone may have refetched while the seat was briefly held.
    await publishSeats(eventId, [seat._id]);
    throw new AppError(409, limitMessage(limit));
  }

  await publishSeats(eventId, [seat._id]);
  return toSeatView(seat, userId, new Date());
}

// Matches the exact hold we created. If it expired and someone else now has
// the seat, nothing matches and their hold is safe.
async function undoHold(seat) {
  await Seat.updateOne(
    {
      _id: seat._id,
      status: 'held',
      heldBy: seat.heldBy,
      holdExpiresAt: seat.holdExpiresAt,
    },
    { $set: { status: 'available' }, $unset: { heldBy: 1, holdExpiresAt: 1 } }
  );
}

async function releaseSeat(eventId, seatId, user) {
  const userId = user._id;
  await findEventFor(viewerOf(user), eventId, 'view'); // 404 for another university
  // One transaction, so the seat and my pending booking change together.
  await mongoose.connection.transaction(async (session) => {
    const seat = await Seat.findOneAndUpdate(
      { _id: seatId, event: eventId, status: 'held', heldBy: userId },
      { $set: { status: 'available' }, $unset: { heldBy: 1, holdExpiresAt: 1 } },
      { session }
    );
    if (!seat) {
      if (!(await Seat.exists({ _id: seatId, event: eventId }).session(session))) {
        throw new AppError(404, 'Seat not found');
      }
      throw new AppError(403, 'You are not holding this seat');
    }

    // A pending booking with this seat can no longer be paid, so cancel it now.
    await Booking.updateMany(
      { user: userId, status: 'pending', seats: seatId },
      { status: 'cancelled' },
      { session }
    );
  });
  // After the commit: the transaction above may have run more than once.
  await publishSeats(eventId, [seatId]);
}

// Runs on a timer in server.js. Only tidies the data: every query above
// already treats an expired hold as available.
async function releaseExpiredHolds() {
  const now = new Date();
  const expiredFilter = { status: 'held', holdExpiresAt: { $lte: now } };
  // Find the seats first, so we know which events to tell.
  const expired = await Seat.find(expiredFilter).select('event').lean();

  // The filter is applied again, so a seat someone re-held since is skipped.
  const result = await Seat.updateMany(
    { ...expiredFilter, _id: { $in: expired.map((seat) => seat._id) } },
    { $set: { status: 'available' }, $unset: { heldBy: 1, holdExpiresAt: 1 } }
  );
  await Booking.updateMany({ status: 'pending', expiresAt: { $lte: now } }, { status: 'expired' });

  // One message per event. publishSeats reads the seats again, so it sends
  // their real status even if one was re-held a moment ago.
  const byEvent = new Map();
  for (const seat of expired) {
    const key = String(seat.event);
    byEvent.set(key, [...(byEvent.get(key) ?? []), seat._id]);
  }
  for (const [eventId, seatIds] of byEvent) await publishSeats(eventId, seatIds);

  return result.modifiedCount;
}

// ---- Used by eventService, always inside a transaction (session) ----

async function createSeats(event, session) {
  const seats = [];
  for (let r = 0; r < event.rows; r++) {
    const row = String.fromCharCode(65 + r); // 0 -> "A", 25 -> "Z"
    for (let number = 1; number <= event.seatsPerRow; number++) {
      seats.push({ event: event._id, label: `${row}${number}`, row, number });
    }
  }
  await Seat.insertMany(seats, { session });
}

async function deleteSeats(eventId, session) {
  const inUse = await Seat.exists({
    event: eventId,
    $or: [{ status: 'booked' }, { status: 'held', holdExpiresAt: { $gt: new Date() } }],
  }).session(session);
  if (inUse) throw new AppError(409, 'Some seats are booked or on hold, so this cannot be changed now');

  // If someone holds a seat after the check above, this delete conflicts with
  // their write. MongoDB then retries the transaction, and the check sees it.
  await Seat.deleteMany({ event: eventId }).session(session);
  // Pending bookings point at the old seats, so they can't be paid any more.
  await Booking.updateMany({ event: eventId, status: 'pending' }, { status: 'cancelled' }, { session });
}

// For events created before seats existed. Safe to run more than once.
async function createMissingSeats() {
  let fixed = 0;
  // A maintenance script across every university, so it opts out of scoping.
  for (const { _id } of await Event.find().select('_id').setOptions({ allUniversities: true })) {
    if (await Seat.exists({ event: _id })) continue;
    await mongoose.connection.transaction(async (session) => {
      const event = await Event.findOne({ _id }).session(session).setOptions({ allUniversities: true });
      if (event) await createSeats(event, session);
    });
    fixed++;
  }
  return fixed;
}

// Seats booked before bookedBy existed: copy the booking's user onto them.
// Safe to run more than once.
async function fillBookedBy() {
  const seats = await Seat.find({ status: 'booked', bookedBy: { $exists: false }, booking: { $exists: true } })
    .populate('booking', 'user')
    .lean();
  let fixed = 0;
  for (const seat of seats) {
    if (!seat.booking) continue;
    await Seat.updateOne({ _id: seat._id, bookedBy: { $exists: false } }, { bookedBy: seat.booking.user });
    fixed++;
  }
  return fixed;
}

module.exports = {
  HOLD_MS,
  getSeatMap,
  holdSeat,
  undoHold,
  releaseSeat,
  releaseExpiredHolds,
  createSeats,
  deleteSeats,
  createMissingSeats,
  fillBookedBy,
};
