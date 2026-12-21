const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');

const PASSWORD = 'password123';

// Creates a user with any role and returns a logged-in agent.
// A supertest agent keeps cookies between requests, like a browser.
async function loginAs(role, email = `${role}@test.com`) {
  const passwordHash = await bcrypt.hash(PASSWORD, 4); // low cost keeps tests fast
  const user = await User.create({ name: role, email, passwordHash, role });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return { agent, user };
}

function eventData(overrides = {}) {
  return {
    title: 'Tech Fest',
    description: 'Annual fest',
    venue: 'Main Auditorium',
    startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    pricePaise: 19900,
    rows: 5,
    seatsPerRow: 10,
    ...overrides,
  };
}

// Holds each seat and fails the test if any hold is refused.
async function holdSeats(agent, eventId, seats) {
  for (const seat of seats) {
    await agent.post(`/api/events/${eventId}/seats/${seat._id}/hold`).expect(200);
  }
}

module.exports = { loginAs, eventData, holdSeats, PASSWORD };
