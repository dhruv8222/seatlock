const http = require('http');
const jwt = require('jsonwebtoken');
const { io: connect } = require('socket.io-client');
const app = require('../src/app');
const Event = require('../src/models/Event');
const Seat = require('../src/models/Seat');
const seatService = require('../src/services/seatService');
const { initSocket } = require('../src/realtime/socket');
const { loginAs, eventData, TEST_UNIVERSITY_ID } = require('./helpers');

// A real server on a free port, with Socket.IO attached, like server.js.
let httpServer;
let io;
let url;

beforeAll(async () => {
  httpServer = http.createServer(app);
  io = initSocket(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${httpServer.address().port}`;
});

afterAll(async () => {
  await io.close(); // also closes httpServer
});

let organizer;
let me;
let clients;

beforeEach(async () => {
  organizer = await loginAs('organizer');
  me = await loginAs('user', 'me@test.com');
  clients = [];
});

afterEach(() => {
  for (const client of clients) client.disconnect();
});

async function createEvent() {
  const res = await organizer.agent
    .post('/api/events')
    .send(eventData({ rows: 1, seatsPerRow: 5 }))
    .expect(201);
  const eventId = res.body.event._id;
  const seats = await Seat.find({ event: eventId }).sort({ number: 1 });
  return { eventId, seats };
}

function cookieFor(user) {
  return `token=${jwt.sign({ userId: user._id }, process.env.JWT_SECRET)}`;
}

// Connects (as a visitor, or with a user's login cookie), joins the event's
// room and records every message it gets.
async function watch(eventId, user) {
  const client = connect(url, {
    extraHeaders: user ? { Cookie: cookieFor(user) } : {},
    auth: { university: 'TU' }, // a visitor's chosen university; ignored when logged in
    reconnection: false,
  });
  clients.push(client);
  client.messages = [];
  client.onAny((name, data) => client.messages.push({ name, data }));

  const reply = await client.timeout(5000).emitWithAck('seats:join', { eventId });
  expect(reply).toEqual({ ok: true });
  return client;
}

// Resolves when the client has received `count` messages in total.
function waitForMessages(client, count) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No message arrived')), 5000);
    const check = () => {
      if (client.messages.length < count) return;
      clearTimeout(timer);
      client.offAny(check);
      resolve(client.messages);
    };
    client.onAny(check);
    check();
  });
}

const holdUrl = (eventId, seat) => `/api/events/${eventId}/seats/${seat._id}/hold`;

test('two clients in the same room both get the update', async () => {
  const { eventId, seats } = await createEvent();
  const holder = await watch(eventId, me.user);
  const visitor = await watch(eventId);

  await me.agent.post(holdUrl(eventId, seats[0])).expect(200);

  const expected = {
    name: 'seats:update',
    data: { eventId, seats: [{ id: String(seats[0]._id), status: 'held' }] },
  };
  expect(await waitForMessages(holder, 1)).toEqual([expected]);
  expect(await waitForMessages(visitor, 1)).toEqual([expected]);
});

test("a client in another event's room does not get the update", async () => {
  const a = await createEvent();
  const b = await createEvent();
  const watcherA = await watch(a.eventId);
  const watcherB = await watch(b.eventId);

  await me.agent.post(holdUrl(a.eventId, a.seats[0])).expect(200);
  await waitForMessages(watcherA, 1);

  // Now change event B. If A's update had leaked, it would arrive first.
  await me.agent.post(holdUrl(b.eventId, b.seats[0])).expect(200);
  const messages = await waitForMessages(watcherB, 1);
  expect(messages).toHaveLength(1);
  expect(messages[0].data.eventId).toBe(b.eventId);
});

test('joining another event leaves the first room', async () => {
  const a = await createEvent();
  const b = await createEvent();
  const client = await watch(a.eventId);
  await client.timeout(5000).emitWithAck('seats:join', { eventId: b.eventId });

  await me.agent.post(holdUrl(a.eventId, a.seats[0])).expect(200);
  await me.agent.post(holdUrl(b.eventId, b.seats[0])).expect(200);
  const messages = await waitForMessages(client, 1);
  expect(messages).toHaveLength(1);
  expect(messages[0].data.eventId).toBe(b.eventId);
});

test('no message ever says who holds a seat', async () => {
  const { eventId, seats } = await createEvent();
  // The holder's own socket gets exactly the same messages as a visitor.
  const holder = await watch(eventId, me.user);
  const visitor = await watch(eventId);

  // Hold, release, hold again, book.
  await me.agent.post(holdUrl(eventId, seats[0])).expect(200);
  await me.agent.delete(holdUrl(eventId, seats[0])).expect(204);
  await me.agent.post(holdUrl(eventId, seats[0])).expect(200);
  const checkout = await me.agent
    .post('/api/bookings/checkout')
    .send({ eventId, seatIds: [String(seats[0]._id)] })
    .expect(201);
  await me.agent.post(`/api/bookings/${checkout.body.booking.id}/pay`).send({ outcome: 'success' }).expect(200);

  // A hold that expires and is cleaned up.
  await me.agent.post(holdUrl(eventId, seats[1])).expect(200);
  await Seat.updateOne({ _id: seats[1]._id }, { holdExpiresAt: new Date(Date.now() - 1000) });
  await seatService.releaseExpiredHolds();

  const id0 = String(seats[0]._id);
  const id1 = String(seats[1]._id);
  const statuses = [
    [id0, 'held'],
    [id0, 'available'],
    [id0, 'held'],
    [id0, 'booked'],
    [id1, 'held'],
    [id1, 'available'],
  ];
  const expected = statuses.map(([id, status]) => ({
    name: 'seats:update',
    data: { eventId, seats: [{ id, status }] },
  }));
  // Checkout also says "something changed" for the organizer's dashboard:
  // just the event id, the same for everyone.
  expected.splice(3, 0, { name: 'event:activity', data: { eventId } });

  // toEqual checks the exact keys, so any extra field would fail here.
  expect(await waitForMessages(holder, 7)).toEqual(expected);
  expect(await waitForMessages(visitor, 7)).toEqual(expected);
  expect(JSON.stringify(holder.messages)).not.toContain(String(me.user._id));
  expect(JSON.stringify(holder.messages)).not.toMatch(/heldBy|expires|booking/i);
});

test('a check-in tells the room only "something changed", with no ticket details', async () => {
  const { eventId, seats } = await createEvent();
  await me.agent.post(holdUrl(eventId, seats[0])).expect(200);
  const checkout = await me.agent
    .post('/api/bookings/checkout')
    .send({ eventId, seatIds: [String(seats[0]._id)] })
    .expect(201);
  const paid = await me.agent.post(`/api/bookings/${checkout.body.booking.id}/pay`).send({ outcome: 'success' }).expect(200);
  const visitor = await watch(eventId);

  await organizer.agent.post(`/api/events/${eventId}/check-in`).send({ ticketCode: paid.body.booking.ticketCode }).expect(200);

  expect(await waitForMessages(visitor, 1)).toEqual([{ name: 'event:activity', data: { eventId } }]);
  // A refused scan (already checked in) changes nothing and sends nothing.
  await organizer.agent.post(`/api/events/${eventId}/check-in`).send({ ticketCode: paid.body.booking.ticketCode }).expect(409);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(visitor.messages).toHaveLength(1);
});

test('a free booking: reserving books the seat once; cancelling frees it and tells the dashboard', async () => {
  const { eventId, seats } = await createEvent();
  await Event.updateOne({ _id: eventId, university: TEST_UNIVERSITY_ID }, { pricePaise: 0 });
  await me.agent.post(holdUrl(eventId, seats[0])).expect(200);
  const checkout = await me.agent
    .post('/api/bookings/checkout')
    .send({ eventId, seatIds: [String(seats[0]._id)] })
    .expect(201);
  const bookingId = checkout.body.booking.id;
  const visitor = await watch(eventId);

  // Five reserves at once: the booking is confirmed once, so ONE message.
  await Promise.all(Array.from({ length: 5 }, () => me.agent.post(`/api/bookings/${bookingId}/reserve`).expect(200)));
  await me.agent.post(`/api/bookings/${bookingId}/cancel`).expect(200);

  const id = String(seats[0]._id);
  expect(await waitForMessages(visitor, 3)).toEqual([
    { name: 'seats:update', data: { eventId, seats: [{ id, status: 'booked' }] } },
    { name: 'seats:update', data: { eventId, seats: [{ id, status: 'available' }] } },
    { name: 'event:activity', data: { eventId } },
  ]);
  // A second cancel changes nothing and sends nothing.
  await me.agent.post(`/api/bookings/${bookingId}/cancel`).expect(200);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(visitor.messages).toHaveLength(3);
  expect(JSON.stringify(visitor.messages)).not.toContain(String(me.user._id));
});

test('a failed hold sends nothing', async () => {
  const { eventId, seats } = await createEvent();
  const other = await loginAs('user', 'other@test.com');
  await me.agent.post(holdUrl(eventId, seats[0])).expect(200);
  const client = await watch(eventId); // joins after the first hold

  await other.agent.post(holdUrl(eventId, seats[0])).expect(409);
  // A change that does send, so we know any message for the 409 would be here.
  await other.agent.post(holdUrl(eventId, seats[1])).expect(200);

  const messages = await waitForMessages(client, 1);
  expect(messages).toHaveLength(1);
  expect(messages[0].data.seats).toEqual([{ id: String(seats[1]._id), status: 'held' }]);
});

test('changing the layout sends seats:reset and deleting sends event:deleted', async () => {
  const { eventId } = await createEvent();
  const client = await watch(eventId);

  // A title change does not touch seats, so it sends nothing.
  await organizer.agent.put(`/api/events/${eventId}`).send(eventData({ title: 'New', rows: 1, seatsPerRow: 5 })).expect(200);
  await organizer.agent.put(`/api/events/${eventId}`).send(eventData({ rows: 2, seatsPerRow: 5 })).expect(200);
  await organizer.agent.delete(`/api/events/${eventId}`).expect(204);

  expect(await waitForMessages(client, 2)).toEqual([
    { name: 'seats:reset', data: { eventId } },
    { name: 'event:deleted', data: { eventId } },
  ]);
});

test('joining a missing or badly formed event is refused', async () => {
  const client = connect(url, { reconnection: false });
  clients.push(client);
  const join = (eventId) => client.timeout(5000).emitWithAck('seats:join', { eventId });

  expect(await join('not-an-id')).toEqual({ ok: false, message: 'Event not found' });
  expect(await join('507f1f77bcf86cd799439011')).toEqual({ ok: false, message: 'Event not found' });
  expect(await join({ $ne: null })).toEqual({ ok: false, message: 'Event not found' });
});

test('the socket reads the login cookie, and visitors are allowed', async () => {
  const { eventId } = await createEvent();
  await watch(eventId, me.user);
  await watch(eventId);

  const sockets = await io.in(`event:${eventId}`).fetchSockets();
  expect(sockets.map((socket) => socket.data.userId).sort()).toEqual(
    [String(me.user._id), null].sort()
  );
});
