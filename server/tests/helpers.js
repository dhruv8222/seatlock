const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const Community = require('../src/models/Community');
const University = require('../src/models/University');
const User = require('../src/models/User');

const PASSWORD = 'password123';

// Every test runs inside this university unless it makes another one.
// Fixed ids, so eventData() can use them without a database call.
const TEST_UNIVERSITY_ID = new mongoose.Types.ObjectId('64a000000000000000000001');
const TEST_COMMUNITY_ID = new mongoose.Types.ObjectId('64a000000000000000000002');
const TEST_SCHOOLS = [
  { code: 'ENG', name: 'School of Engineering' },
  { code: 'LAW', name: 'School of Law' },
  { code: 'MGMT', name: 'School of Management' },
];

async function upsertIgnoringRace(Model, _id, doc) {
  try {
    await Model.updateOne({ _id }, { $setOnInsert: doc }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err; // two parallel calls: the other one made it
  }
}

// The collections are emptied after every test, so this runs again each time.
async function ensureTestUniversity() {
  await upsertIgnoringRace(University, TEST_UNIVERSITY_ID, { name: 'Test University', shortCode: 'TU', schools: TEST_SCHOOLS });
  await upsertIgnoringRace(Community, TEST_COMMUNITY_ID, { name: 'Test Club', nameKey: 'test club', type: 'club', university: TEST_UNIVERSITY_ID });
}

// Creates a user with any role and returns a logged-in agent. By default a
// 2nd-year engineering student at Test University; organizers are in Test Club.
// A supertest agent keeps cookies between requests, like a browser.
async function loginAs(role, email = `${role}@test.com`, profile = {}) {
  await ensureTestUniversity();
  const passwordHash = await bcrypt.hash(PASSWORD, 4); // low cost keeps tests fast
  const user = await User.create({
    name: role,
    email,
    passwordHash,
    role,
    university: TEST_UNIVERSITY_ID,
    roleType: 'student',
    school: 'ENG',
    year: 2,
    communities: role === 'organizer' ? [TEST_COMMUNITY_ID] : [],
    ...profile,
  });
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
    community: String(TEST_COMMUNITY_ID),
    category: 'other',
    eligibility: { openTo: 'all', schools: [], years: [] },
    status: 'published',
    ...overrides,
  };
}

// Holds each seat and fails the test if any hold is refused.
async function holdSeats(agent, eventId, seats) {
  for (const seat of seats) {
    await agent.post(`/api/events/${eventId}/seats/${seat._id}/hold`).expect(200);
  }
}

module.exports = {
  loginAs,
  eventData,
  holdSeats,
  ensureTestUniversity,
  PASSWORD,
  TEST_UNIVERSITY_ID,
  TEST_COMMUNITY_ID,
  TEST_SCHOOLS,
};
