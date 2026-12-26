const request = require('supertest');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const Event = require('../src/models/Event');
const Payment = require('../src/models/Payment');
const Seat = require('../src/models/Seat');
const bookingService = require('../src/services/bookingService');
const seatService = require('../src/services/seatService');
const { loginAs, eventData, holdSeats, TEST_UNIVERSITY_ID } = require('./helpers');

const PRICE = 19900;

let organizer;
let eventId;
let seats;
let me;

beforeEach(async () => {
  organizer = await loginAs('organizer');
  const res = await organizer.agent
    .post('/api/events')
    .send(eventData({ rows: 2, seatsPerRow: 5, pricePaise: PRICE }))
    .expect(201);
  eventId = res.body.event._id;
  seats = await Seat.find({ event: eventId }).sort({ row: 1, number: 1 });
  me = await loginAs('user', 'me@test.com');
});

const ids = (list) => list.map((seat) => String(seat._id));

function checkout(agent, list, extra = {}) {
  return agent.post('/api/bookings/checkout').send({ eventId, seatIds: ids(list), ...extra });
}

function pay(agent, bookingId, outcome = 'success') {
  return agent.post(`/api/bookings/${bookingId}/pay`).send({ outcome });
}

function expireHold(seat) {
  return Seat.updateOne({ _id: seat._id }, { holdExpiresAt: new Date(Date.now() - 1000) });
}

// Hold the seats and check out. Returns the booking from the response.
async function holdAndCheckout(list, agent = me.agent) {
  await holdSeats(agent, eventId, list);
  return (await checkout(agent, list).expect(201)).body.booking;
}

describe('successful booking', () => {
  test('hold, checkout and pay: booking confirmed and seats booked', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    expect(booking).toMatchObject({
      status: 'pending',
      seatLabels: ['A1', 'A2'],
      amountPaise: 2 * PRICE,
      event: { id: eventId, title: 'Tech Fest' },
    });

    const paid = await pay(me.agent, booking.id).expect(200);
    expect(paid.body.booking).toMatchObject({ id: booking.id, status: 'confirmed' });

    for (const seat of await Seat.find({ _id: { $in: ids(seats.slice(0, 2)) } })) {
      expect(seat.status).toBe('booked');
      expect(String(seat.booking)).toBe(booking.id);
      expect(seat.heldBy).toBeUndefined();
    }
    const payment = await Payment.findOne({ booking: booking.id });
    expect(payment.status).toBe('paid');
    expect(payment.paymentId).toMatch(/^sim_pay_/);

    const mine = await me.agent.get('/api/bookings/mine').expect(200);
    expect(mine.body.bookings.map((b) => b.id)).toEqual([booking.id]);
  });

  test("tickets carry the event's cover, category and status, and show a cancelled event", async () => {
    await Event.updateOne(
      { _id: eventId, university: TEST_UNIVERSITY_ID },
      { coverImageUrl: 'https://img.example.com/fest.png', category: 'fest' }
    );
    const booking = await holdAndCheckout([seats[0]]);
    expect(booking.event).toEqual({
      id: eventId,
      title: 'Tech Fest',
      venue: 'Main Auditorium',
      startsAt: expect.any(String),
      status: 'published',
      category: 'fest',
      coverImageUrl: 'https://img.example.com/fest.png',
    });

    // The organizer cancels: the pending booking is cancelled and its event says so.
    await organizer.agent.put(`/api/events/${eventId}`).send(eventData({ rows: 2, seatsPerRow: 5, pricePaise: PRICE, status: 'cancelled' })).expect(200);
    const after = await me.agent.get(`/api/bookings/${booking.id}`).expect(200);
    expect(after.body.booking.event.status).toBe('cancelled');
  });

  test('checkout does not extend the hold', async () => {
    await holdSeats(me.agent, eventId, [seats[0]]);
    const before = (await Seat.findById(seats[0]._id)).holdExpiresAt;
    await checkout(me.agent, [seats[0]]).expect(201);
    expect((await Seat.findById(seats[0]._id)).holdExpiresAt).toEqual(before);
  });
});

describe('price', () => {
  test('a price from the client is ignored and later price changes do not apply', async () => {
    await holdSeats(me.agent, eventId, seats.slice(0, 3));
    const res = await checkout(me.agent, seats.slice(0, 3), { amountPaise: 1, pricePaise: 1 })
      .expect(201);
    expect(res.body.booking.amountPaise).toBe(3 * PRICE);

    await Event.updateOne({ _id: eventId, university: TEST_UNIVERSITY_ID }, { pricePaise: 99900 });
    const paid = await pay(me.agent, res.body.booking.id).expect(200);
    expect(paid.body.booking.amountPaise).toBe(3 * PRICE);
    expect((await Payment.findOne({ booking: res.body.booking.id })).amountPaise).toBe(3 * PRICE);
  });
});

describe('expired holds', () => {
  test('an expired hold books nothing and expires the booking', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    await expireHold(seats[0]);

    const res = await pay(me.agent, booking.id).expect(409);
    expect(res.body.message).toMatch(/holds expired, so nothing was booked/);

    expect((await Booking.findById(booking.id)).status).toBe('expired');
    expect((await Seat.findById(seats[0]._id)).status).not.toBe('booked');
    expect((await Payment.findOne({ booking: booking.id })).status).not.toBe('paid');
    await pay(me.agent, booking.id).expect(409); // stays expired
  });

  test('one expired seat out of three books none of them', async () => {
    const three = seats.slice(0, 3);
    const booking = await holdAndCheckout(three);
    await expireHold(three[1]);

    await pay(me.agent, booking.id).expect(409);

    const after = await Seat.find({ _id: { $in: ids(three) } });
    expect(after.filter((seat) => seat.status === 'booked')).toHaveLength(0);
    expect((await Booking.findById(booking.id)).status).toBe('expired');
  });

  test('someone else taking an expired seat also books none', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    await expireHold(seats[1]);
    const other = await loginAs('user', 'other@test.com');
    await holdSeats(other.agent, eventId, [seats[1]]);

    await pay(me.agent, booking.id).expect(409);
    const seat = await Seat.findById(seats[1]._id);
    expect(seat.status).toBe('held');
    expect(String(seat.heldBy)).toBe(String(other.user._id));
    expect((await Seat.findById(seats[0]._id)).status).toBe('held'); // my other hold is untouched
  });

  test('the cleanup job marks old pending bookings as expired', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    await Booking.updateOne({ _id: booking.id }, { expiresAt: new Date(Date.now() - 1000) });

    const view = await me.agent.get(`/api/bookings/${booking.id}`).expect(200);
    expect(view.body.booking.status).toBe('expired'); // even before cleanup

    await seatService.releaseExpiredHolds();
    expect((await Booking.findById(booking.id)).status).toBe('expired');
  });
});

describe('paying twice', () => {
  test('paying again returns the same confirmed booking', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    const first = await pay(me.agent, booking.id).expect(200);
    const second = await pay(me.agent, booking.id).expect(200);

    expect(second.body.booking).toEqual(first.body.booking);
    expect(await Booking.countDocuments()).toBe(1);
  });

  test('paying at the same time confirms once and returns the same booking', async () => {
    for (let round = 0; round < 5; round++) {
      await Booking.deleteMany({});
      await Payment.deleteMany({});
      await Seat.updateMany({ event: eventId }, { $set: { status: 'available' }, $unset: { heldBy: 1, holdExpiresAt: 1, booking: 1 } });
      const booking = await holdAndCheckout(seats.slice(0, 2));
      const { orderId, amountPaise } = await Payment.findOne({ booking: booking.id });
      const paid = { amountPaise, currency: 'INR' };

      // Calls the service directly so the calls really overlap.
      const results = await Promise.all(
        [1, 2, 3, 4, 5].map((n) => bookingService.confirmPayment(orderId, `pay_${round}_${n}`, paid))
      );

      for (const result of results) expect(result).toEqual(results[0]);
      expect(results[0].status).toBe('confirmed');
      expect(await Booking.countDocuments({ status: 'confirmed' })).toBe(1);
      const payment = await Payment.findOne({ orderId });
      expect(payment.status).toBe('paid');
      expect(payment.paymentId).toMatch(/^pay_/); // set once, by the winner
    }
  });
});

describe('simulated failed payment', () => {
  test('fail once, then succeed', async () => {
    const booking = await holdAndCheckout([seats[0]]);

    const failed = await pay(me.agent, booking.id, 'failure').expect(402);
    expect(failed.body.message).toMatch(/Simulated payment failed/);
    expect((await Payment.findOne({ booking: booking.id })).status).toBe('failed');
    expect((await Booking.findById(booking.id)).status).toBe('pending');

    await pay(me.agent, booking.id).expect(200);
    expect((await Payment.findOne({ booking: booking.id })).status).toBe('paid');
  });

  test('a paid payment never goes back to failed', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    await pay(me.agent, booking.id).expect(200);

    await pay(me.agent, booking.id, 'failure').expect(409);
    expect((await Payment.findOne({ booking: booking.id })).status).toBe('paid');
    expect((await Booking.findById(booking.id)).status).toBe('confirmed');
  });

  test('a failure never overwrites a paid payment, even if the booking still says pending', async () => {
    // The state a failure request could see if a success finished just after
    // it read the booking: the payment is paid but the booking looked pending.
    const booking = await holdAndCheckout([seats[0]]);
    await Payment.updateOne({ booking: booking.id }, { status: 'paid', paymentId: 'race' });

    await pay(me.agent, booking.id, 'failure').expect(402);
    expect((await Payment.findOne({ booking: booking.id })).status).toBe('paid');
  });

  test('an unknown outcome is rejected', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    await pay(me.agent, booking.id, 'maybe').expect(400);
  });
});

describe("another user's booking", () => {
  test('cannot be seen or paid', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    const other = await loginAs('user', 'other@test.com');

    await other.agent.get(`/api/bookings/${booking.id}`).expect(404);
    await pay(other.agent, booking.id).expect(404);
    await pay(other.agent, booking.id, 'failure').expect(404);
    expect((await other.agent.get('/api/bookings/mine').expect(200)).body.bookings).toEqual([]);

    expect((await Booking.findById(booking.id)).status).toBe('pending');
    expect((await Payment.findOne({ booking: booking.id })).status).toBe('created');
  });

  test('visitors must log in', async () => {
    await request(app).get('/api/bookings/mine').expect(401);
    await request(app).post('/api/bookings/checkout').send({}).expect(401);
  });

  test('badly formed booking ids return 404', async () => {
    await me.agent.get('/api/bookings/not-an-id').expect(404);
    await pay(me.agent, 'not-an-id').expect(404);
  });
});

describe('checkout rules', () => {
  test('repeating checkout returns the same booking', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    const again = await checkout(me.agent, seats.slice(0, 2).reverse()).expect(200);
    expect(again.body.booking.id).toBe(booking.id);
    expect(await Booking.countDocuments()).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
  });

  test('checkouts at the same time create one booking', async () => {
    await holdSeats(me.agent, eventId, seats.slice(0, 2));
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        bookingService.checkout(me.user, eventId, ids(seats.slice(0, 2)))
      )
    );

    expect(new Set(results.map((r) => String(r.booking.id))).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await Booking.countDocuments()).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
  });

  test('checking out different seats cancels the old pending booking', async () => {
    const first = await holdAndCheckout([seats[0]]);
    await holdSeats(me.agent, eventId, [seats[1]]);
    const second = (await checkout(me.agent, seats.slice(0, 2)).expect(201)).body.booking;

    expect(second.id).not.toBe(first.id);
    expect((await Booking.findById(first.id)).status).toBe('cancelled');
    await pay(me.agent, first.id).expect(409);
    await pay(me.agent, second.id).expect(200);
  });

  test('releasing a seat cancels my pending booking straight away', async () => {
    const booking = await holdAndCheckout(seats.slice(0, 2));
    await me.agent.delete(`/api/events/${eventId}/seats/${seats[1]._id}/hold`).expect(204);

    expect((await Booking.findById(booking.id)).status).toBe('cancelled');
    const res = await pay(me.agent, booking.id).expect(409);
    expect(res.body.message).toMatch(/cancelled/);
    expect((await Seat.findById(seats[0]._id)).status).toBe('held'); // the other seat stays held
  });

  test('every seat must be held by me and not expired', async () => {
    const other = await loginAs('user', 'other@test.com');
    await holdSeats(other.agent, eventId, [seats[1]]);
    await holdSeats(me.agent, eventId, [seats[0], seats[2]]);

    const res = await checkout(me.agent, seats.slice(0, 2)).expect(409); // not held by me
    expect(res.body.message).toMatch(/A2/);
    await checkout(me.agent, [seats[3]]).expect(409); // not held at all

    await expireHold(seats[2]);
    await checkout(me.agent, [seats[2]]).expect(409); // expired
    expect(await Booking.countDocuments()).toBe(0);
  });

  test('seats must belong to the event', async () => {
    const organizer = await loginAs('organizer', 'org2@test.com');
    const res = await organizer.agent.post('/api/events').send(eventData()).expect(201);
    const otherSeat = await Seat.findOne({ event: res.body.event._id });
    await holdSeats(me.agent, res.body.event._id, [otherSeat]);

    await checkout(me.agent, [otherSeat]).expect(409);
  });

  test.each([
    ['no seats', { seatIds: [] }],
    ['7 seats', { seatIds: Array.from({ length: 7 }, (_, i) => `${'0'.repeat(23)}${i}`) }],
    ['the same seat twice', { seatIds: ['0'.repeat(24), '0'.repeat(24)] }],
    ['a bad seat id', { seatIds: ['nope'] }],
    ['a bad event id', { eventId: 'nope' }],
  ])('rejects %s', async (_, change) => {
    await me.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: ids([seats[0]]), ...change })
      .expect(400);
  });

  test('deleting an event cancels its pending bookings', async () => {
    const booking = await holdAndCheckout([seats[0]]);
    await expireHold(seats[0]); // an active hold would block the delete

    await organizer.agent.delete(`/api/events/${eventId}`).expect(204);
    expect((await Booking.findById(booking.id)).status).toBe('cancelled');
  });
});
