const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const Payment = require('../src/models/Payment');
const Seat = require('../src/models/Seat');
const University = require('../src/models/University');
const Volunteer = require('../src/models/Volunteer');
const { loginAs, eventData, holdSeats } = require('./helpers');

const PRICE = 10000; // ₹100 a seat
const MINUTE = 60 * 1000;

let organizer;
let eventId;
let seats;

beforeEach(async () => {
  organizer = await loginAs('organizer');
  eventId = await createEvent(organizer);
  seats = await Seat.find({ event: eventId }).sort({ number: 1 });
});

async function createEvent(owner, overrides = {}) {
  const res = await owner.agent
    .post('/api/events')
    .send(eventData({ pricePaise: PRICE, rows: 1, seatsPerRow: 10, ...overrides }))
    .expect(201);
  return res.body.event._id;
}

// A booking written straight to the database, so each test controls every status.
let codeCounter = 0;
async function addBooking(user, onEvent, seatList, fields = {}) {
  return Booking.create({
    user: user._id,
    event: onEvent,
    seats: seatList.map((seat) => seat._id),
    seatLabels: seatList.map((seat) => seat.label),
    amountPaise: PRICE * seatList.length,
    expiresAt: new Date(Date.now() + 5 * MINUTE),
    ...fields,
    ...(fields.status === 'confirmed' && { ticketCode: `CODE${String(++codeCounter).padStart(16, '0')}` }),
  });
}

async function addPayment(booking, status) {
  return Payment.create({ booking: booking._id, amountPaise: booking.amountPaise, provider: 'simulated', status });
}

// Seats 0-1: booked, checked in. Seat 2: booked. Seat 3: held now.
// Seat 4: a hold that ran out (counts as available). Seats 5-9: available.
// Bookings: 2 confirmed (paid), 1 pending, 1 pending past its time,
// 1 expired with a payment to refund, 1 cancelled with a refunded payment.
async function buildFixture() {
  const buyer = (await loginAs('user', 'asha@test.com', { name: 'asha' })).user;
  const other = (await loginAs('user', 'ravi@test.com', { name: 'ravi' })).user;
  const late = (await loginAs('user', 'meera@test.com', { name: 'meera' })).user;

  const now = Date.now();
  const checkedIn = await addBooking(buyer, eventId, seats.slice(0, 2), {
    status: 'confirmed',
    confirmedAt: new Date(now - 30 * MINUTE),
    checkedInAt: new Date(now - MINUTE),
    checkedInBy: organizer.user._id,
  });
  await addBooking(other, eventId, [seats[2]], { status: 'confirmed', confirmedAt: new Date(now - 20 * MINUTE) });
  await Seat.updateMany({ _id: { $in: seats.slice(0, 3).map((s) => s._id) } }, { status: 'booked' });

  await Seat.updateOne({ _id: seats[3]._id }, { status: 'held', heldBy: late._id, holdExpiresAt: new Date(now + 3 * MINUTE) });
  await Seat.updateOne({ _id: seats[4]._id }, { status: 'held', heldBy: buyer._id, holdExpiresAt: new Date(now - 1000) });

  await addBooking(late, eventId, [seats[3]], { status: 'pending' });
  await addBooking(buyer, eventId, [seats[4]], { status: 'pending', expiresAt: new Date(now - 1000) });
  const expired = await addBooking(other, eventId, seats.slice(5, 10), { status: 'expired' });
  const cancelled = await addBooking(late, eventId, seats.slice(5, 8), { status: 'cancelled' });
  await addPayment(expired, 'refund_due'); // 5 seats: ₹500 still to refund
  await addPayment(cancelled, 'refunded'); // 3 seats: ₹300 refunded

  return { checkedIn, buyer, other };
}

describe('the numbers', () => {
  test('seats, revenue, refunds and check-ins are all correct', async () => {
    await buildFixture();

    const res = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);

    expect(res.body.sales).toEqual({
      total: 10,
      booked: 3,
      held: 1, // the hold that ran out is not counted...
      available: 6, // ...it is available, as everywhere else
      bookings: 2,
      seatsSold: 3,
      revenuePaise: 3 * PRICE, // confirmed only: not pending, expired or refunded
      checkedInBookings: 1,
      checkedInSeats: 2,
      checkedInPercent: 67, // 2 of 3 seats
      refunds: 2,
      refundedPaise: 3 * PRICE,
      refundDuePaise: 5 * PRICE,
    });
  });

  test('revenue ignores pending, expired and refunded bookings', async () => {
    const buyer = (await loginAs('user', 'asha@test.com', { name: 'asha' })).user;
    const other = (await loginAs('user', 'ravi@test.com', { name: 'ravi' })).user;
    await addBooking(buyer, eventId, [seats[0]], { status: 'pending' });
    const expired = await addBooking(other, eventId, [seats[1]], { status: 'expired' });
    await addPayment(expired, 'refunded');

    const { body } = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);

    expect(body.sales.revenuePaise).toBe(0);
    expect(body.sales.bookings).toBe(0);
    expect(body.sales.refundedPaise).toBe(PRICE);
  });

  test('an event with no sales shows zeros, and 0% checked in', async () => {
    const { body } = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);

    expect(body.sales).toMatchObject({ total: 10, available: 10, held: 0, booked: 0, revenuePaise: 0, checkedInPercent: 0 });
    expect(body.recentBookings).toEqual([]);
    expect(body.recentCheckIns).toEqual([]);
  });

  test('recent bookings: newest first, names only, pending past its time shows expired', async () => {
    await buildFixture();

    const { body } = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);

    expect(body.recentBookings.map((b) => [b.name, b.status, b.seatLabels.length])).toEqual([
      ['meera', 'cancelled', 3],
      ['ravi', 'expired', 5],
      ['asha', 'expired', 1], // pending, but its time is up
      ['meera', 'pending', 1],
      ['ravi', 'confirmed', 1],
      ['asha', 'confirmed', 2],
    ]);
    expect(Object.keys(body.recentBookings[0]).sort()).toEqual(['amountPaise', 'createdAt', 'id', 'name', 'seatLabels', 'status']);
    expect(JSON.stringify(body)).not.toContain('@test.com'); // no emails
  });

  test('recent check-ins name the attendee and who scanned them', async () => {
    await buildFixture();

    const { body } = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);

    expect(body.recentCheckIns).toEqual([
      expect.objectContaining({ name: 'asha', seatLabels: ['A1', 'A2'], checkedInBy: 'organizer' }),
    ]);
  });

  test("another event's bookings and refunds are not mixed in", async () => {
    const otherEvent = await createEvent(organizer);
    const otherSeats = await Seat.find({ event: otherEvent }).sort({ number: 1 });
    const buyer = (await loginAs('user', 'asha@test.com', { name: 'asha' })).user;
    await addBooking(buyer, otherEvent, otherSeats.slice(0, 4), { status: 'confirmed' });
    await addPayment(await addBooking(buyer, otherEvent, [otherSeats[5]], { status: 'expired' }), 'refunded');

    const { body } = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);

    expect(body.sales).toMatchObject({ seatsSold: 0, revenuePaise: 0, refunds: 0 });
  });

  test('the real flow: hold, pay and check in all show up', async () => {
    const attendee = await loginAs('user', 'asha@test.com');
    await holdSeats(attendee.agent, eventId, seats.slice(0, 2));
    const checkout = await attendee.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: seats.slice(0, 2).map((s) => String(s._id)) })
      .expect(201);
    const before = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);
    expect(before.body.sales).toMatchObject({ held: 2, booked: 0, revenuePaise: 0 });

    const paid = await attendee.agent.post(`/api/bookings/${checkout.body.booking.id}/pay`).send({ outcome: 'success' }).expect(200);
    await organizer.agent.post(`/api/events/${eventId}/check-in`).send({ ticketCode: paid.body.booking.ticketCode }).expect(200);

    const after = await organizer.agent.get(`/api/events/${eventId}/dashboard`).expect(200);
    expect(after.body.sales).toMatchObject({ held: 0, booked: 2, seatsSold: 2, revenuePaise: 2 * PRICE, checkedInSeats: 2, checkedInPercent: 100 });
  });
});

describe('My events list', () => {
  test('each of my events has its own sales numbers', async () => {
    await buildFixture();
    const second = await createEvent(organizer, { pricePaise: 0, rows: 2, seatsPerRow: 5 });

    const { body } = await organizer.agent.get('/api/events/mine').expect(200);

    const byId = new Map(body.events.map((event) => [event._id, event.sales]));
    expect(byId.get(eventId)).toMatchObject({ total: 10, seatsSold: 3, revenuePaise: 3 * PRICE, checkedInPercent: 67 });
    expect(byId.get(second)).toMatchObject({ total: 10, available: 10, seatsSold: 0, revenuePaise: 0 });
  });
});

describe('who can see it', () => {
  const url = () => `/api/events/${eventId}/dashboard`;

  test('a visitor gets 401', async () => {
    await request(app).get(url()).expect(401);
  });

  test('a user and a volunteer get 403, even an assigned volunteer', async () => {
    const user = await loginAs('user', 'asha@test.com');
    const volunteer = await loginAs('volunteer', 'vol@test.com');
    await Volunteer.create({ event: eventId, user: volunteer.user._id, addedBy: organizer.user._id });

    await user.agent.get(url()).expect(403);
    await volunteer.agent.get(url()).expect(403);
  });

  test('another organizer of the same university gets 403', async () => {
    const other = await loginAs('organizer', 'other-org@test.com');
    await other.agent.get(url()).expect(403);
  });

  test('an organizer of another university gets 404', async () => {
    const elsewhere = await University.create({ name: 'Other University', shortCode: 'OU', schools: [{ code: 'ENG', name: 'Engineering' }] });
    const stranger = await loginAs('organizer', 'ou-org@test.com', { university: elsewhere._id, communities: [] });
    await stranger.agent.get(url()).expect(404);
  });

  test('a bad or unknown id gets 404', async () => {
    await organizer.agent.get('/api/events/not-an-id/dashboard').expect(404);
    await organizer.agent.get(`/api/events/${new mongoose.Types.ObjectId()}/dashboard`).expect(404);
  });

  test("my events list never includes someone else's events", async () => {
    const other = await loginAs('organizer', 'other-org@test.com');
    const { body } = await other.agent.get('/api/events/mine').expect(200);
    expect(body.events).toEqual([]);
  });
});

describe('the index', () => {
  test("one event's bookings are found with the { event, createdAt } index, not a full scan", async () => {
    await buildFixture();
    const plan = await Booking.find({ event: eventId }).sort({ createdAt: -1 }).explain('queryPlanner');
    const text = JSON.stringify(plan[0]?.queryPlanner?.winningPlan ?? plan.queryPlanner.winningPlan);
    expect(text).toContain('event_1_createdAt_-1');
    expect(text).not.toContain('COLLSCAN');
  });
});
