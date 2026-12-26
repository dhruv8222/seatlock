const http = require('http');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const Community = require('../src/models/Community');
const Event = require('../src/models/Event');
const Seat = require('../src/models/Seat');
const University = require('../src/models/University');
const { initSocket } = require('../src/realtime/socket');
const { loginAs, eventData, holdSeats, TEST_UNIVERSITY_ID } = require('./helpers');

// Test University (TU) is "A". This file adds "B".
let a; // { organizer, user, eventId, seats }
let b;

async function makeUniversityB() {
  const university = await University.create({ name: 'Other University', shortCode: 'OU', schools: [{ code: 'ENG', name: 'Engineering' }] });
  const community = await Community.create({ name: 'OU Club', type: 'club', university: university._id });
  const profile = { university: university._id };
  const organizer = await loginAs('organizer', 'org@ou.test', { ...profile, communities: [community._id] });
  const user = await loginAs('user', 'user@ou.test', profile);
  return { university, community, organizer, user };
}

async function createEvent(owner, overrides) {
  const res = await owner.agent.post('/api/events').send(eventData({ rows: 1, seatsPerRow: 4, ...overrides })).expect(201);
  const seats = await Seat.find({ event: res.body.event._id }).sort({ number: 1 });
  return { eventId: res.body.event._id, seats };
}

beforeEach(async () => {
  const organizerA = await loginAs('organizer');
  const userA = await loginAs('user', 'user@tu.test');
  a = { organizer: organizerA, user: userA, ...(await createEvent(organizerA)) };
  const other = await makeUniversityB();
  b = { ...other, ...(await createEvent(other.organizer, { community: String(other.community._id), title: 'OU Fest' })) };
});

describe('another university is invisible', () => {
  test('every route that takes an event returns 404 for another university', async () => {
    const id = b.eventId;
    const seat = b.seats[0]._id;
    const agent = a.user.agent;
    const orgAgent = a.organizer.agent; // even an organizer

    const routes = {
      'GET event': () => agent.get(`/api/events/${id}`),
      'GET seat map': () => agent.get(`/api/events/${id}/seats`),
      'POST hold': () => agent.post(`/api/events/${id}/seats/${seat}/hold`),
      'DELETE hold': () => agent.delete(`/api/events/${id}/seats/${seat}/hold`),
      'POST checkout': () => agent.post('/api/bookings/checkout').send({ eventId: id, seatIds: [String(seat)] }),
      'POST check-in': () => orgAgent.post(`/api/events/${id}/check-in`).send({ ticketCode: 'ABCDEFGHJKLMNPQRSTUV' }),
      'GET volunteers': () => orgAgent.get(`/api/events/${id}/volunteers`),
      'POST volunteer': () => orgAgent.post(`/api/events/${id}/volunteers`).send({ email: 'user@tu.test' }),
      'DELETE volunteer': () => orgAgent.delete(`/api/events/${id}/volunteers/${a.user.user._id}`),
      'PUT event': () => orgAgent.put(`/api/events/${id}`).send(eventData()),
      'DELETE event': () => orgAgent.delete(`/api/events/${id}`),
    };
    for (const [route, send] of Object.entries(routes)) {
      const res = await send();
      expect({ route, status: res.status }).toEqual({ route, status: 404 });
    }
    // Nothing changed in B.
    expect(await Seat.countDocuments({ event: id, status: 'held' })).toBe(0);
    expect(await Event.countDocuments({ _id: id, university: b.university._id })).toBe(1);
  });

  test('lists show only my university', async () => {
    const mine = await a.user.agent.get('/api/events').expect(200);
    expect(mine.body.events.map((e) => e._id)).toEqual([a.eventId]);
    const theirs = await b.user.agent.get('/api/events').expect(200);
    expect(theirs.body.events.map((e) => e._id)).toEqual([b.eventId]);
  });

  test("a logged-in user can't switch university with the header", async () => {
    const res = await a.user.agent.get('/api/events').set('X-University', 'OU').expect(200);
    expect(res.body.events.map((e) => e._id)).toEqual([a.eventId]);
    await a.user.agent.get(`/api/events/${b.eventId}`).set('X-University', 'OU').expect(404);
  });

  test('visitors choose a university first and see only its events', async () => {
    const none = await request(app).get('/api/events').expect(400);
    expect(none.body.reason).toBe('no_university');
    await request(app).get('/api/events').set('X-University', 'NOPE').expect(400);

    const tu = await request(app).get('/api/events').set('X-University', 'tu').expect(200);
    expect(tu.body.events.map((e) => e._id)).toEqual([a.eventId]);
    await request(app).get(`/api/events/${b.eventId}`).set('X-University', 'TU').expect(404);
    await request(app).get(`/api/events/${b.eventId}/seats`).set('X-University', 'TU').expect(404);
    await request(app).get(`/api/events/${a.eventId}`).expect(404); // no university chosen
  });

  test("check-in never reveals another university's event", async () => {
    // A confirmed ticket at B, scanned at A's event by A's organizer.
    await holdSeats(b.user.agent, b.eventId, [b.seats[0]]);
    const checkout = await b.user.agent
      .post('/api/bookings/checkout')
      .send({ eventId: b.eventId, seatIds: [String(b.seats[0]._id)] })
      .expect(201);
    const paid = await b.user.agent.post(`/api/bookings/${checkout.body.booking.id}/pay`).send({ outcome: 'success' }).expect(200);

    const res = await a.organizer.agent.post(`/api/events/${a.eventId}/check-in`).send({ ticketCode: paid.body.booking.ticketCode }).expect(404);
    expect(res.body).toEqual({ message: 'Unknown ticket', reason: 'unknown_code' });
    expect(JSON.stringify(res.body)).not.toContain('OU Fest');
  });

  test("an organizer can't add someone from another university as a volunteer", async () => {
    const res = await a.organizer.agent.post(`/api/events/${a.eventId}/volunteers`).send({ email: 'user@ou.test' }).expect(404);
    expect(res.body.message).toMatch(/No account uses this email/);
  });

  test("an organizer can only create events for their own communities", async () => {
    await a.organizer.agent.post('/api/events').send(eventData({ community: String(b.community._id) })).expect(403);
    // The university always comes from the organizer, whatever the body says.
    const res = await a.organizer.agent.post('/api/events').send({ ...eventData(), university: String(b.university._id) }).expect(201);
    const saved = await Event.findOne({ _id: res.body.event._id, university: TEST_UNIVERSITY_ID });
    expect(saved).not.toBeNull();
  });

  test("my bookings and tickets stay mine; another university's user can't open them", async () => {
    await holdSeats(a.user.agent, a.eventId, [a.seats[0]]);
    const checkout = await a.user.agent
      .post('/api/bookings/checkout')
      .send({ eventId: a.eventId, seatIds: [String(a.seats[0]._id)] })
      .expect(201);
    await b.user.agent.get(`/api/bookings/${checkout.body.booking.id}`).expect(404);
    await b.user.agent.post(`/api/bookings/${checkout.body.booking.id}/pay`).send({ outcome: 'success' }).expect(404);
  });
});

describe('the socket room uses the same rule', () => {
  let httpServer;
  let url;
  const clients = [];
  beforeAll(async () => {
    httpServer = http.createServer(app);
    initSocket(httpServer);
    await new Promise((resolve) => httpServer.listen(0, resolve));
    url = `http://localhost:${httpServer.address().port}`;
  });
  afterEach(() => clients.splice(0).forEach((c) => c.disconnect()));
  afterAll(() => new Promise((resolve) => httpServer.close(resolve)));

  const join = async (options, eventId) => {
    const client = connect(url, { reconnection: false, ...options });
    clients.push(client);
    return client.timeout(5000).emitWithAck('seats:join', { eventId });
  };

  test("another university's room is refused, for users and visitors", async () => {
    const cookie = `token=${jwt.sign({ userId: a.user.user._id }, process.env.JWT_SECRET)}`;
    expect(await join({ extraHeaders: { Cookie: cookie } }, b.eventId)).toEqual({ ok: false, message: 'Event not found' });
    expect(await join({ extraHeaders: { Cookie: cookie } }, a.eventId)).toEqual({ ok: true });
    expect(await join({ auth: { university: 'TU' } }, b.eventId)).toEqual({ ok: false, message: 'Event not found' });
    expect(await join({ auth: { university: 'OU' } }, b.eventId)).toEqual({ ok: true });
    expect(await join({}, a.eventId)).toEqual({ ok: false, message: 'Event not found' }); // none chosen
  });
});

describe('the tripwire', () => {
  test('an Event query without a university throws', async () => {
    await expect(Event.find({})).rejects.toThrow(/without a university/);
    await expect(Event.findById(a.eventId)).rejects.toThrow(/without a university/);
    await expect(Event.countDocuments()).rejects.toThrow(/without a university/);
    await expect(Event.updateOne({ _id: a.eventId }, { title: 'x' })).rejects.toThrow(/without a university/);
    await expect(Event.aggregate([{ $match: {} }])).rejects.toThrow(/aggregate/);
    // System jobs opt out on purpose.
    expect(await Event.countDocuments({}).setOptions({ allUniversities: true })).toBe(2);
  });

  test('populating my booking\'s event works (marked as a system query)', async () => {
    await holdSeats(a.user.agent, a.eventId, [a.seats[0]]);
    await a.user.agent.post('/api/bookings/checkout').send({ eventId: a.eventId, seatIds: [String(a.seats[0]._id)] }).expect(201);
    const res = await a.user.agent.get('/api/bookings/mine').expect(200);
    expect(res.body.bookings[0].event.title).toBe('Tech Fest');
    expect(await Booking.countDocuments()).toBe(1);
  });
});
