const request = require('supertest');
const app = require('../src/app');
const Event = require('../src/models/Event');
const User = require('../src/models/User');
const { loginAs, eventData, TEST_UNIVERSITY_ID } = require('./helpers');

test('a logged-out visitor cannot create an event', async () => {
  await request(app).post('/api/events').send(eventData()).expect(401);
});

test.each(['user', 'volunteer'])('a %s cannot create, edit or delete events', async (role) => {
  const { user: organizer } = await loginAs('organizer');
  const event = await Event.create({ ...eventData(), organizer: organizer._id, university: TEST_UNIVERSITY_ID });
  const { agent } = await loginAs(role);

  await agent.post('/api/events').send(eventData()).expect(403);
  await agent.put(`/api/events/${event._id}`).send(eventData()).expect(403);
  await agent.delete(`/api/events/${event._id}`).expect(403);
  expect(await Event.countDocuments({ university: TEST_UNIVERSITY_ID })).toBe(1);
});

test('an organizer can create an event', async () => {
  const { agent } = await loginAs('organizer');
  await agent.post('/api/events').send(eventData()).expect(201);
});

test('a role change applies without logging in again', async () => {
  const { agent, user } = await loginAs('organizer');
  await User.updateOne({ _id: user._id }, { role: 'user' });
  await agent.post('/api/events').send(eventData()).expect(403);
});
