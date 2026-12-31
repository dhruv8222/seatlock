const env = require('../src/config/env');
const Booking = require('../src/models/Booking');
const Event = require('../src/models/Event');
const Payment = require('../src/models/Payment');
const Seat = require('../src/models/Seat');
const razorpayApi = require('../src/payments/razorpayApi');
const bookingService = require('../src/services/bookingService');
const checkInService = require('../src/services/checkInService');
const seatService = require('../src/services/seatService');
const { loginAs, eventData, holdSeats, TEST_UNIVERSITY_ID } = require('./helpers');

let organizer;
let me;
let eventId;
let seats;

async function createEvent(overrides = {}) {
  const res = await organizer.agent
    .post('/api/events')
    .send(eventData({ pricePaise: 0, rows: 2, seatsPerRow: 10, ...overrides }))
    .expect(201);
  return { event: res.body.event, seats: await Seat.find({ event: res.body.event._id }).sort({ row: 1, number: 1 }) };
}

beforeEach(async () => {
  organizer = await loginAs('organizer');
  me = await loginAs('user', 'me@test.com');
  ({ seats } = await createEvent());
  eventId = String(seats[0].event);
});

const ids = (list) => list.map((seat) => String(seat._id));
const holdUrl = (seat, event = eventId) => `/api/events/${event}/seats/${seat._id}/hold`;
const expireHold = (seat) => Seat.updateOne({ _id: seat._id }, { holdExpiresAt: new Date(Date.now() - 1000) });

async function holdAndCheckout(list, agent = me.agent, event = eventId) {
  await holdSeats(agent, event, list);
  return (await agent.post('/api/bookings/checkout').send({ eventId: event, seatIds: ids(list) }).expect(201)).body.booking;
}

async function reserved(list, agent = me.agent) {
  const booking = await holdAndCheckout(list, agent);
  return (await agent.post(`/api/bookings/${booking.id}/reserve`).expect(200)).body.booking;
}

describe('reserving a free booking', () => {
  test('confirms without any payment', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    expect(booking.amountPaise).toBe(0);
    expect(booking.status).toBe('pending');

    const res = await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(200);
    expect(res.body.booking.status).toBe('confirmed');
    expect(res.body.booking.ticketCode).toMatch(/^[A-Z0-9]+$/);
    expect(await Payment.countDocuments()).toBe(0);

    for (const seat of seats.slice(0, 2)) {
      const saved = await Seat.findById(seat._id);
      expect(saved.status).toBe('booked');
      expect(String(saved.booking)).toBe(booking.id);
      expect(String(saved.bookedBy)).toBe(String(me.user._id));
      expect(saved.heldBy).toBeUndefined();
    }
  });

  test('with Razorpay as the provider, Razorpay is never called', async () => {
    const provider = jest.replaceProperty(env, 'paymentProvider', 'razorpay');
    const spies = ['createOrder', 'fetchPayment', 'refundPayment'].map((name) => jest.spyOn(razorpayApi, name));
    try {
      const booking = await holdAndCheckout([seats[0]]);
      // The payment routes refuse a free booking instead of asking Razorpay.
      const order = await me.agent.post(`/api/bookings/${booking.id}/razorpay-order`).expect(409);
      expect(order.body.message).toBe(bookingService.FREE_MESSAGE);

      await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(200);
      expect((await Booking.findById(booking.id)).status).toBe('confirmed');
      expect(await Payment.countDocuments()).toBe(0);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      provider.restore();
      spies.forEach((spy) => spy.mockRestore());
    }
  });

  test('the simulated pay route refuses a free booking', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    const res = await me.agent.post(`/api/bookings/${booking.id}/pay`).send({ outcome: 'success' }).expect(409);
    expect(res.body.message).toBe(bookingService.FREE_MESSAGE);
    expect((await Booking.findById(booking.id)).status).toBe('pending');
  });

  test('reserving again returns the same confirmed booking', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    const first = await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(200);
    const second = await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(200);
    expect(second.body.booking.ticketCode).toBe(first.body.booking.ticketCode);
    expect(second.body.booking.confirmedAt).toBe(first.body.booking.confirmedAt);
  });

  test('reserving at the same time confirms once', async () => {
    // Calls the service directly so the calls really overlap. Several rounds,
    // because a race does not happen every time.
    for (let round = 0; round < 3; round++) {
      const user = (await loginAs('user', `racer${round}@test.com`)).user;
      const booking = await holdAndCheckout([seats[round]], (await loginAs('user', `agent${round}@test.com`)).agent);
      // Give the booking to `user` so each round starts clean.
      await Booking.updateOne({ _id: booking.id }, { user: user._id });
      await Seat.updateOne({ _id: seats[round]._id }, { heldBy: user._id });

      const results = await Promise.all(
        Array.from({ length: 5 }, () => bookingService.reserveFreeBooking(booking.id, user._id))
      );
      const codes = new Set(results.map((r) => r.ticketCode));
      expect(codes.size).toBe(1);
      expect(results.every((r) => r.status === 'confirmed')).toBe(true);
      expect((await Booking.findById(booking.id)).ticketCode).toBe([...codes][0]);
    }
  });

  test('an expired hold books nothing and expires the booking', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    await expireHold(seats[1]);

    const res = await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(409);
    expect(res.body.message).toMatch(/holds expired/);
    expect((await Booking.findById(booking.id)).status).toBe('expired');
    // All or nothing: the seat whose hold was still fine was not booked either.
    expect(await Seat.countDocuments({ event: eventId, status: 'booked' })).toBe(0);
    expect((await Seat.findById(seats[0]._id)).status).toBe('held');
    // And it can't be reserved later.
    await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(409);
  });

  test("a paid booking can't be reserved, and someone else's booking is not found", async () => {
    const paid = await createEvent({ pricePaise: 5000, rows: 1, seatsPerRow: 3 });
    const paidBooking = await holdAndCheckout([paid.seats[0]], me.agent, paid.event._id);
    await me.agent.post(`/api/bookings/${paidBooking.id}/reserve`).expect(409);
    expect((await Booking.findById(paidBooking.id)).status).toBe('pending');

    const booking = await holdAndCheckout([seats[0]]);
    const other = await loginAs('user', 'other@test.com');
    await other.agent.post(`/api/bookings/${booking.id}/reserve`).expect(404);
    await other.agent.post(`/api/bookings/${booking.id}/cancel`).expect(404);
  });
});

describe('seat limit per person', () => {
  test('defaults to 6 and must be from 1 to 6', async () => {
    expect((await Event.findOne({ _id: eventId, university: TEST_UNIVERSITY_ID })).maxSeatsPerUser).toBe(6);
    for (const bad of [0, 7, 2.5, 'two']) {
      await organizer.agent.post('/api/events').send(eventData({ maxSeatsPerUser: bad })).expect(400);
    }
    const res = await organizer.agent.post('/api/events').send(eventData({ maxSeatsPerUser: 2 })).expect(201);
    expect(res.body.event.maxSeatsPerUser).toBe(2);
  });

  test('a 3rd seat is refused when the limit is 2, and expired holds do not count', async () => {
    const { event, seats: list } = await createEvent({ maxSeatsPerUser: 2 });
    await holdSeats(me.agent, event._id, list.slice(0, 2));
    const res = await me.agent.post(holdUrl(list[2], event._id)).expect(409);
    expect(res.body.message).toBe('You can have at most 2 seats for this event');

    await expireHold(list[0]);
    await me.agent.post(holdUrl(list[2], event._id)).expect(200);
  });

  test('booked seats count too, until the booking is cancelled', async () => {
    const { event, seats: list } = await createEvent({ maxSeatsPerUser: 2 });
    const booking = await holdAndCheckout(list.slice(0, 2), me.agent, event._id);
    await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(200);
    await me.agent.post(holdUrl(list[5], event._id)).expect(409);

    await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(200);
    await me.agent.post(holdUrl(list[5], event._id)).expect(200);
  });

  test('20 holds at the same time never leave a user with more than the limit', async () => {
    const { event, seats: list } = await createEvent({ maxSeatsPerUser: 2 });
    const results = await Promise.allSettled(
      list.map((seat) => seatService.holdSeat(event._id, seat._id, me.user))
    );

    // The safety rule. How many of the 20 win depends on timing: 0, 1 or 2
    // (if every request claims before any re-counts, all of them back off).
    // It is never more than the limit.
    const held = await Seat.countDocuments({ event: event._id, heldBy: me.user._id, status: 'held' });
    expect(held).toBeLessThanOrEqual(2);
    // Every success is a real hold, every refusal is the limit message, and
    // every refused claim was undone (no seat is left held by nobody's success).
    const won = results.filter((r) => r.status === 'fulfilled');
    expect(won).toHaveLength(held);
    for (const r of results.filter((r) => r.status === 'rejected')) {
      expect(r.reason).toMatchObject({ status: 409, message: 'You can have at most 2 seats for this event' });
    }
    expect(await Seat.countDocuments({ event: event._id, status: 'held' })).toBe(held);

    // The limit doesn't refuse everyone: trying again one at a time fills
    // up to exactly the limit, whatever the burst left, and no further.
    const free = await Seat.find({ event: event._id, status: 'available' }).sort({ number: 1 });
    for (const seat of free.slice(0, 2 - held)) {
      await me.agent.post(holdUrl(seat, event._id)).expect(200);
    }
    const third = await me.agent.post(holdUrl(free[2 - held], event._id)).expect(409);
    expect(third.body.message).toBe('You can have at most 2 seats for this event');
    expect(await Seat.countDocuments({ event: event._id, heldBy: me.user._id, status: 'held' })).toBe(2);
  });

  test('booked seats count under parallel requests too', async () => {
    const { event, seats: list } = await createEvent({ maxSeatsPerUser: 3 });
    const booking = await holdAndCheckout(list.slice(0, 2), me.agent, event._id);
    await me.agent.post(`/api/bookings/${booking.id}/reserve`).expect(200);

    const results = await Promise.allSettled(
      list.slice(2, 12).map((seat) => seatService.holdSeat(event._id, seat._id, me.user))
    );
    const held = await Seat.countDocuments({ event: event._id, heldBy: me.user._id, status: 'held' });
    expect(held).toBeLessThanOrEqual(1);
    expect(held).toBe(results.filter((r) => r.status === 'fulfilled').length);
  });
});

describe('cancelling a free booking', () => {
  test('frees the seats, keeps the booking in My tickets, and the QR stops working', async () => {
    const booking = await reserved(seats.slice(0, 2));
    const res = await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(200);
    expect(res.body.booking.status).toBe('cancelled');
    expect(res.body.booking.cancelledAt).toBeTruthy();
    expect(res.body.booking.ticketCode).toBeUndefined();

    for (const seat of seats.slice(0, 2)) {
      const saved = await Seat.findById(seat._id);
      expect(saved.status).toBe('available');
      expect(saved.booking).toBeUndefined();
      expect(saved.bookedBy).toBeUndefined();
    }
    // Someone else can take them now.
    const other = await loginAs('user', 'other@test.com');
    await other.agent.post(holdUrl(seats[0])).expect(200);

    const mine = await me.agent.get('/api/bookings/mine').expect(200);
    expect(mine.body.bookings.map((b) => [b.id, b.status])).toEqual([[booking.id, 'cancelled']]);

    const scan = checkInService.checkIn(eventId, booking.ticketCode, organizer.user);
    await expect(scan).rejects.toMatchObject({ status: 409, details: { reason: 'not_confirmed' } });
  });

  test('cancelling again returns the cancelled booking and changes nothing', async () => {
    const booking = await reserved([seats[0]]);
    const first = await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(200);
    await me.agent.post(holdUrl(seats[0])).expect(200); // I take the seat again
    const second = await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(200);
    expect(second.body.booking.cancelledAt).toBe(first.body.booking.cancelledAt);
    expect((await Seat.findById(seats[0]._id)).status).toBe('held'); // my new hold is untouched
  });

  test("a paid booking can't be cancelled", async () => {
    const paid = await createEvent({ pricePaise: 5000, rows: 1, seatsPerRow: 3 });
    const booking = await holdAndCheckout([paid.seats[0]], me.agent, paid.event._id);
    await me.agent.post(`/api/bookings/${booking.id}/pay`).send({ outcome: 'success' }).expect(200);

    const res = await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(409);
    expect(res.body.message).toBe("Paid bookings can't be cancelled yet");
    expect((await Booking.findById(booking.id)).status).toBe('confirmed');
    expect((await Seat.findById(paid.seats[0]._id)).status).toBe('booked');
  });

  test("can't be cancelled once the event has started, after check-in, or before it is confirmed", async () => {
    const pending = await holdAndCheckout([seats[0]]);
    await me.agent.post(`/api/bookings/${pending.id}/cancel`).expect(409);

    const booking = (await me.agent.post(`/api/bookings/${pending.id}/reserve`).expect(200)).body.booking;
    await checkInService.checkIn(eventId, booking.ticketCode, organizer.user);
    const used = await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(409);
    expect(used.body.message).toMatch(/check-in/);

    const later = await reserved([seats[1]]);
    await Event.updateOne({ _id: eventId, university: TEST_UNIVERSITY_ID }, { startsAt: new Date(Date.now() - 60000) });
    const started = await me.agent.post(`/api/bookings/${later.id}/cancel`).expect(409);
    expect(started.body.message).toMatch(/started/);
    expect((await Seat.findById(seats[1]._id)).status).toBe('booked');
  });

  test('cancel and check-in at the same moment: exactly one wins', async () => {
    for (let round = 0; round < 5; round++) {
      const guest = await loginAs('user', `guest${round}@test.com`);
      const booking = await reserved([seats[round]], guest.agent);
      const [cancel, scan] = await Promise.allSettled([
        bookingService.cancelFreeBooking(booking.id, guest.user._id),
        checkInService.checkIn(eventId, booking.ticketCode, organizer.user),
      ]);
      expect([cancel.status, scan.status].filter((s) => s === 'fulfilled')).toHaveLength(1);

      const saved = await Booking.findById(booking.id);
      const seat = await Seat.findById(seats[round]._id);
      if (cancel.status === 'fulfilled') {
        expect(saved.status).toBe('cancelled');
        expect(saved.checkedInAt).toBeUndefined();
        expect(seat.status).toBe('available');
      } else {
        expect(saved.status).toBe('confirmed');
        expect(saved.checkedInAt).toBeTruthy();
        expect(seat.status).toBe('booked');
      }
    }
  });

  test('the dashboard no longer counts it', async () => {
    const booking = await reserved(seats.slice(0, 2));
    await me.agent.post(`/api/bookings/${booking.id}/cancel`).expect(200);
    const { body } = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);
    expect(body.sales).toMatchObject({ booked: 0, seatsSold: 0, bookings: 0, available: 20 });
    expect(body.recentBookings[0]).toMatchObject({ id: booking.id, status: 'cancelled' });
  });
});

test('backfill records who booked seats booked before this stage', async () => {
  const booking = await reserved([seats[0]]);
  await Seat.updateOne({ _id: seats[0]._id }, { $unset: { bookedBy: 1 } });
  expect(await seatService.fillBookedBy()).toBe(1);
  expect(String((await Seat.findById(seats[0]._id)).bookedBy)).toBe(String(me.user._id));
  expect(await seatService.fillBookedBy()).toBe(0); // safe to run again
  expect(booking.status).toBe('confirmed');
});
