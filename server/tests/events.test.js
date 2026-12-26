const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const Event = require('../src/models/Event');
const { loginAs, eventData, TEST_UNIVERSITY_ID } = require('./helpers');

const HOUR = 60 * 60 * 1000;

describe('public access', () => {
  test('anyone can list upcoming events, soonest first', async () => {
    const { user } = await loginAs('organizer');
    const at = (ms) => new Date(Date.now() + ms);
    await Event.create([
      { ...eventData({ title: 'Later', startsAt: at(48 * HOUR) }), organizer: user._id, university: TEST_UNIVERSITY_ID },
      { ...eventData({ title: 'Sooner', startsAt: at(HOUR) }), organizer: user._id, university: TEST_UNIVERSITY_ID },
      { ...eventData({ title: 'Past', startsAt: at(-HOUR) }), organizer: user._id, university: TEST_UNIVERSITY_ID },
    ]);

    const res = await request(app).get('/api/events').set('X-University', 'TU').expect(200);
    expect(res.body.events.map((e) => e.title)).toEqual(['Sooner', 'Later']);
  });

  test('anyone can view an event, without seeing the organizer email', async () => {
    const { user } = await loginAs('organizer');
    const event = await Event.create({ ...eventData(), organizer: user._id, university: TEST_UNIVERSITY_ID });

    const res = await request(app).get(`/api/events/${event._id}`).set('X-University', 'TU').expect(200);
    expect(res.body.event.organizer).toEqual({ _id: String(user._id), name: 'organizer' });
  });

  test('returns 404 for an unknown or badly formed id', async () => {
    await request(app).get(`/api/events/${new mongoose.Types.ObjectId()}`).expect(404);
    await request(app).get('/api/events/not-an-id').expect(404);
  });
});

describe('ownership', () => {
  let owner;
  let other;
  let eventId;

  beforeEach(async () => {
    owner = await loginAs('organizer', 'owner@test.com');
    other = await loginAs('organizer', 'other@test.com');
    const res = await owner.agent.post('/api/events').send(eventData()).expect(201);
    eventId = res.body.event._id;
  });

  test('the owner can edit and delete', async () => {
    const res = await owner.agent
      .put(`/api/events/${eventId}`)
      .send(eventData({ title: 'New title' }))
      .expect(200);
    expect(res.body.event.title).toBe('New title');

    await owner.agent.delete(`/api/events/${eventId}`).expect(204);
    expect(await Event.findOne({ _id: eventId, university: TEST_UNIVERSITY_ID })).toBeNull();
  });

  test('another organizer cannot edit or delete', async () => {
    await other.agent.put(`/api/events/${eventId}`).send(eventData({ title: 'Hacked' })).expect(403);
    await other.agent.delete(`/api/events/${eventId}`).expect(403);

    const event = await Event.findOne({ _id: eventId, university: TEST_UNIVERSITY_ID });
    expect(event.title).toBe('Tech Fest');
  });

  test('the owner cannot be set through the body', async () => {
    const body = eventData({ organizer: String(other.user._id) });
    const created = await owner.agent.post('/api/events').send(body).expect(201);
    expect(created.body.event.organizer).toBe(String(owner.user._id));

    const updated = await owner.agent.put(`/api/events/${eventId}`).send(body).expect(200);
    expect(updated.body.event.organizer).toBe(String(owner.user._id));
  });
});

test.each([
  ['empty title', { title: '  ' }],
  ['past date', { startsAt: '2020-01-01T10:00:00Z' }],
  ['invalid date', { startsAt: 'soon' }],
  ['negative price', { pricePaise: -1 }],
  ['decimal price', { pricePaise: 99.5 }],
  ['zero rows', { rows: 0 }],
  ['too many rows', { rows: 27 }],
  ['decimal rows', { rows: 2.5 }],
  ['zero seats per row', { seatsPerRow: 0 }],
  ['too many seats per row', { seatsPerRow: 51 }],
])('rejects an event with %s', async (_, change) => {
  const { agent } = await loginAs('organizer');
  await agent.post('/api/events').send(eventData(change)).expect(400);
});
