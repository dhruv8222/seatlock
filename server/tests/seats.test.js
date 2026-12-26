const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const Event = require('../src/models/Event');
const Seat = require('../src/models/Seat');
const User = require('../src/models/User');
const seatService = require('../src/services/seatService');
const { loginAs, eventData, TEST_UNIVERSITY_ID } = require('./helpers');

const MINUTE = 60 * 1000;

let organizer;
let eventId;
let seats;

beforeEach(async () => {
  organizer = await loginAs('organizer');
  const res = await organizer.agent
    .post('/api/events')
    .send(eventData({ rows: 2, seatsPerRow: 5 }))
    .expect(201);
  eventId = res.body.event._id;
  seats = await Seat.find({ event: eventId }).sort({ row: 1, number: 1 });
});

const seatsUrl = () => `/api/events/${eventId}/seats`;
const holdUrl = (seat) => `${seatsUrl()}/${seat._id}/hold`;

function expireHold(seat) {
  return Seat.updateOne({ _id: seat._id }, { holdExpiresAt: new Date(Date.now() - 1000) });
}

describe('holding a seat', () => {
  test('100 users request the same seat at once: one gets 200, 99 get 409', async () => {
    const users = await User.insertMany(
      Array.from({ length: 100 }, (_, i) => ({
        name: `User ${i}`,
        email: `user${i}@test.com`,
        passwordHash: 'not-used',
        university: TEST_UNIVERSITY_ID,
      }))
    );
    const cookies = users.map(
      (user) => `token=${jwt.sign({ userId: user._id }, process.env.JWT_SECRET)}`
    );

    const responses = await Promise.all(
      cookies.map((cookie) => request(app).post(holdUrl(seats[0])).set('Cookie', cookie))
    );

    const statuses = responses.map((res) => res.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(99);

    // The database agrees with the response: the winner holds the seat.
    const seat = await Seat.findById(seats[0]._id);
    expect(seat.status).toBe('held');
    expect(String(seat.heldBy)).toBe(String(users[statuses.indexOf(200)]._id));
  });

  test('a hold lasts 5 minutes and cannot be extended by holding again', async () => {
    const { agent } = await loginAs('user');
    const res = await agent.post(holdUrl(seats[0])).expect(200);
    expect(res.body.seat).toMatchObject({ label: 'A1', status: 'held', heldByMe: true });
    expect(res.body.seat.expiresInMs).toBeGreaterThan(4.5 * MINUTE);
    expect(res.body.seat.expiresInMs).toBeLessThanOrEqual(5 * MINUTE);

    const again = await agent.post(holdUrl(seats[0])).expect(409);
    expect(again.body.message).toBe('Seat A1 was just taken');
  });

  test('an expired hold can be taken by someone else', async () => {
    const first = await loginAs('user', 'first@test.com');
    const second = await loginAs('user', 'second@test.com');

    await first.agent.post(holdUrl(seats[0])).expect(200);
    await second.agent.post(holdUrl(seats[0])).expect(409);

    await expireHold(seats[0]);
    await second.agent.post(holdUrl(seats[0])).expect(200);
    const seat = await Seat.findById(seats[0]._id);
    expect(String(seat.heldBy)).toBe(String(second.user._id));
  });

  test('a booked seat cannot be held', async () => {
    const { agent } = await loginAs('user');
    await Seat.updateOne({ _id: seats[0]._id }, { status: 'booked' });
    await agent.post(holdUrl(seats[0])).expect(409);
  });

  test('visitors must log in', async () => {
    await request(app).post(holdUrl(seats[0])).expect(401);
    await request(app).delete(holdUrl(seats[0])).expect(401);
  });

  test('seats cannot be held once the event has started', async () => {
    const { agent } = await loginAs('user');
    await Event.updateOne({ _id: eventId, university: TEST_UNIVERSITY_ID }, { startsAt: new Date(Date.now() - 1000) });
    await agent.post(holdUrl(seats[0])).expect(409);
  });
});

describe('limit of 6 holds', () => {
  test('a 7th hold is rejected, and expired holds do not count', async () => {
    const { agent } = await loginAs('user');
    for (const seat of seats.slice(0, 6)) await agent.post(holdUrl(seat)).expect(200);
    await agent.post(holdUrl(seats[6])).expect(409);

    await expireHold(seats[0]);
    await agent.post(holdUrl(seats[6])).expect(200);
  });

  test('parallel holds never leave a user with more than 6', async () => {
    const { user } = await loginAs('user');

    // Calls the service directly: over HTTP the requests arrive too spread out
    // to overlap. Several rounds, because a race does not happen every time.
    for (let round = 0; round < 10; round++) {
      await Seat.updateMany({ event: eventId }, { status: 'available' });
      for (const seat of seats.slice(0, 5)) {
        await seatService.holdSeat(eventId, seat._id, user);
      }

      const results = await Promise.allSettled(
        seats.slice(5).map((seat) => seatService.holdSeat(eventId, seat._id, user))
      );

      const held = await Seat.countDocuments({ event: eventId, heldBy: user._id, status: 'held' });
      expect(held).toBeLessThanOrEqual(6);
      // Every success is a real hold, and every rejected claim was undone.
      expect(held).toBe(5 + results.filter((r) => r.status === 'fulfilled').length);
    }
  });

  test("undoing a claim never releases someone else's newer hold", async () => {
    const first = await loginAs('user', 'first@test.com');
    const second = await loginAs('user', 'second@test.com');
    await first.agent.post(holdUrl(seats[0])).expect(200);
    const oldHold = await Seat.findById(seats[0]._id);

    await expireHold(seats[0]);
    await second.agent.post(holdUrl(seats[0])).expect(200);
    await seatService.undoHold(oldHold);

    const seat = await Seat.findById(seats[0]._id);
    expect(seat.status).toBe('held');
    expect(String(seat.heldBy)).toBe(String(second.user._id));
  });
});

describe('releasing a seat', () => {
  test('a user can release their own hold', async () => {
    const { agent } = await loginAs('user');
    await agent.post(holdUrl(seats[0])).expect(200);
    await agent.delete(holdUrl(seats[0])).expect(204);

    const seat = await Seat.findById(seats[0]._id);
    expect(seat.status).toBe('available');
    expect(seat.heldBy).toBeUndefined();
  });

  test("a user cannot release another user's hold", async () => {
    const owner = await loginAs('user', 'owner@test.com');
    const other = await loginAs('user', 'other@test.com');
    await owner.agent.post(holdUrl(seats[0])).expect(200);

    await other.agent.delete(holdUrl(seats[0])).expect(403);
    const seat = await Seat.findById(seats[0]._id);
    expect(seat.status).toBe('held');
    expect(String(seat.heldBy)).toBe(String(owner.user._id));
  });

  test('the cleanup job resets only expired holds', async () => {
    const { agent } = await loginAs('user');
    await agent.post(holdUrl(seats[0])).expect(200);
    await agent.post(holdUrl(seats[1])).expect(200);
    await expireHold(seats[0]);

    expect(await seatService.releaseExpiredHolds()).toBe(1);
    expect((await Seat.findById(seats[0]._id)).status).toBe('available');
    expect((await Seat.findById(seats[1]._id)).status).toBe('held');
  });
});

describe('seat map', () => {
  test('never shows who holds a seat, only whether it is me', async () => {
    const holder = await loginAs('user', 'holder@test.com');
    const other = await loginAs('user', 'other@test.com');
    await holder.agent.post(holdUrl(seats[0])).expect(200);

    const mine = await holder.agent.get(seatsUrl()).expect(200);
    expect(mine.body.seats[0]).toMatchObject({ status: 'held', heldByMe: true });

    for (const client of [other.agent, request(app)]) {
      const res = await client.get(seatsUrl()).set('X-University', 'TU').expect(200);
      expect(res.body.seats[0]).toEqual({
        id: String(seats[0]._id),
        label: 'A1',
        row: 'A',
        number: 1,
        status: 'held',
        heldByMe: false,
      });
      expect(res.text).not.toContain(String(holder.user._id));
    }
  });

  test('shows an expired hold as available before cleanup runs', async () => {
    const { agent } = await loginAs('user');
    await agent.post(holdUrl(seats[0])).expect(200);
    await expireHold(seats[0]);

    const res = await agent.get(seatsUrl()).expect(200);
    expect(res.body.seats[0]).toMatchObject({ status: 'available', heldByMe: false });
  });
});

test('unknown and badly formed ids return 404', async () => {
  const { agent } = await loginAs('user');
  const unknown = new mongoose.Types.ObjectId();
  const seatId = seats[0]._id;

  for (const id of [unknown, 'not-an-id']) {
    await request(app).get(`/api/events/${id}/seats`).expect(404);
    await agent.post(`/api/events/${id}/seats/${seatId}/hold`).expect(404);
    await agent.delete(`/api/events/${id}/seats/${seatId}/hold`).expect(404);
    await agent.post(`${seatsUrl()}/${id}/hold`).expect(404);
    await agent.delete(`${seatsUrl()}/${id}/hold`).expect(404);
  }
});

describe('events and their seats', () => {
  const update = (changes) =>
    organizer.agent
      .put(`/api/events/${eventId}`)
      .send(eventData({ rows: 2, seatsPerRow: 5, ...changes }));

  test('creating an event generates its seats', () => {
    expect(seats.map((seat) => seat.label)).toEqual([
      'A1', 'A2', 'A3', 'A4', 'A5', 'B1', 'B2', 'B3', 'B4', 'B5',
    ]);
  });

  test('changing the layout regenerates the seats', async () => {
    await update({ rows: 1, seatsPerRow: 3 }).expect(200);
    const labels = (await Seat.find({ event: eventId }).sort({ number: 1 })).map((s) => s.label);
    expect(labels).toEqual(['A1', 'A2', 'A3']);
  });

  test('deleting an event deletes its seats', async () => {
    await organizer.agent.delete(`/api/events/${eventId}`).expect(204);
    expect(await Seat.countDocuments({ event: eventId })).toBe(0);
  });

  test.each([
    ['booked', { status: 'booked' }],
    ['held', { status: 'held', holdExpiresAt: new Date(Date.now() + 10 * MINUTE) }],
  ])('a %s seat blocks delete and layout changes, but not other edits', async (_, state) => {
    await Seat.updateOne({ _id: seats[0]._id }, state);

    await organizer.agent.delete(`/api/events/${eventId}`).expect(409);
    await update({ rows: 3 }).expect(409);
    expect((await Event.findOne({ _id: eventId, university: TEST_UNIVERSITY_ID })).rows).toBe(2); // rolled back
    expect(await Seat.countDocuments({ event: eventId })).toBe(10);

    await update({ title: 'New title' }).expect(200);
  });

  test('an expired hold does not block delete', async () => {
    const { agent } = await loginAs('user');
    await agent.post(holdUrl(seats[0])).expect(200);
    await expireHold(seats[0]);
    await organizer.agent.delete(`/api/events/${eventId}`).expect(204);
  });

  test('holding a seat while its event is deleted: only one of them wins', async () => {
    const { agent } = await loginAs('user');
    for (let i = 0; i < 10; i++) {
      const created = await organizer.agent.post('/api/events').send(eventData()).expect(201);
      const id = created.body.event._id;
      const seat = await Seat.findOne({ event: id });

      const [hold, del] = await Promise.all([
        agent.post(`/api/events/${id}/seats/${seat._id}/hold`),
        organizer.agent.delete(`/api/events/${id}`),
      ]);
      expect([[200, 409], [404, 204]]).toContainEqual([hold.status, del.status]);
    }
  });

  test('backfill creates seats only for events that have none', async () => {
    const old = await Event.create({
      ...eventData({ rows: 1, seatsPerRow: 2 }),
      organizer: organizer.user._id,
      university: TEST_UNIVERSITY_ID,
    });

    expect(await seatService.createMissingSeats()).toBe(1);
    expect(await Seat.countDocuments({ event: old._id })).toBe(2);
    expect(await Seat.countDocuments({ event: eventId })).toBe(10);
    expect(await seatService.createMissingSeats()).toBe(0);
  });
});
