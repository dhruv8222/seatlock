const request = require('supertest');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const Event = require('../src/models/Event');
const Seat = require('../src/models/Seat');
const University = require('../src/models/University');
const User = require('../src/models/User');
const { whyNotEligible } = require('../src/services/eligibility');
const { loginAs, eventData, holdSeats, ensureTestUniversity, TEST_UNIVERSITY_ID, PASSWORD } = require('./helpers');

const HOUR = 60 * 60 * 1000;
const at = (ms) => new Date(Date.now() + ms).toISOString();
let organizer;

beforeEach(async () => {
  organizer = await loginAs('organizer');
});

async function createEvent(overrides = {}) {
  const res = await organizer.agent.post('/api/events').send(eventData({ rows: 1, seatsPerRow: 4, ...overrides })).expect(201);
  const seats = await Seat.find({ event: res.body.event._id }).sort({ number: 1 });
  return { eventId: res.body.event._id, seats };
}

const hold = (agent, { eventId, seats }, i = 0) => agent.post(`/api/events/${eventId}/seats/${seats[i]._id}/hold`);
const scoped = (id) => ({ _id: id, university: TEST_UNIVERSITY_ID });

// ---- Who may register ----

describe('eligibility on hold', () => {
  const people = {
    student: { roleType: 'student', school: 'ENG', year: 2 },
    faculty: { roleType: 'faculty', school: 'LAW', year: undefined },
    staff: { roleType: 'staff', school: 'MGMT', year: undefined },
    legacy: { roleType: undefined, school: undefined, year: undefined }, // signed up before 7A
    staffWithYear: { roleType: 'staff', school: 'ENG', year: 1 }, // e.g. a student who later joined the staff
  };

  const cases = [
    // [who, eligibility, expected reason or null]
    ['student', { openTo: 'all' }, null],
    ['legacy', { openTo: 'all' }, null],
    ['faculty', { openTo: 'students' }, 'students_only'],
    ['student', { openTo: 'students' }, null],
    ['student', { openTo: 'faculty_staff' }, 'faculty_staff_only'],
    ['legacy', { openTo: 'faculty_staff' }, 'faculty_staff_only'],
    ['staff', { openTo: 'faculty_staff' }, null],
    ['student', { openTo: 'all', schools: ['LAW', 'MGMT'] }, 'school_not_eligible'],
    ['faculty', { openTo: 'all', schools: ['LAW'] }, null],
    ['student', { openTo: 'students', years: [1, 3] }, 'year_not_eligible'],
    ['student', { openTo: 'students', years: [2] }, null],
    ['faculty', { openTo: 'all', years: [1] }, 'year_not_eligible'],
    ['staffWithYear', { openTo: 'all', years: [1] }, 'year_not_eligible'], // years are for students only
  ];

  test.each(cases)('%s at an event open to %j: %s', async (who, eligibility, reason) => {
    const event = await createEvent({ eligibility: { schools: [], years: [], ...eligibility } });
    const person = await loginAs('user', `${who}@test.com`, people[who]);

    const res = await hold(person.agent, event);

    if (reason === null) {
      expect(res.status).toBe(200);
    } else {
      expect(res.status).toBe(403);
      expect(res.body.reason).toBe(reason);
      expect(await Seat.countDocuments({ event: event.eventId, status: 'held' })).toBe(0);
    }
  });

  test('the reason is written for people', async () => {
    const event = await createEvent({ eligibility: { openTo: 'all', schools: ['LAW', 'MGMT'], years: [] } });
    const student = await loginAs('user', 'eng@test.com');
    const res = await hold(student.agent, event).expect(403);
    expect(res.body.message).toBe('This event is only for: School of Law, School of Management');
  });

  test('invite_only no longer exists', async () => {
    await organizer.agent.post('/api/events').send(eventData({ eligibility: { openTo: 'invite_only' } })).expect(400);
    expect(Event.OPEN_TO).toEqual(['all', 'students', 'faculty_staff']);
  });

  test('schools must exist in the university, and years only apply to students', async () => {
    await organizer.agent.post('/api/events').send(eventData({ eligibility: { openTo: 'all', schools: ['NOPE'] } })).expect(400);
    await organizer.agent.post('/api/events').send(eventData({ eligibility: { openTo: 'faculty_staff', years: [1] } })).expect(400);
  });
});

// ---- Registration window ----

describe('registration window', () => {
  test('before it opens and after it closes, holding is refused with the date', async () => {
    const early = await createEvent({ registrationOpensAt: at(2 * HOUR) });
    const student = await loginAs('user', 's@test.com');
    const res = await hold(student.agent, early).expect(403);
    expect(res.body.reason).toBe('registration_not_open');
    expect(res.body.message).toMatch(/^Registration opens on /);

    const late = await createEvent({ registrationOpensAt: at(-3 * HOUR), registrationClosesAt: at(-HOUR) });
    const closed = await hold(student.agent, late).expect(403);
    expect(closed.body.reason).toBe('registration_closed');

    const open = await createEvent({ registrationOpensAt: at(-HOUR), registrationClosesAt: at(2 * HOUR) });
    await hold(student.agent, open).expect(200);
  });

  test('checkout is refused if registration closed after the hold', async () => {
    const event = await createEvent({ registrationClosesAt: at(2 * HOUR) });
    const student = await loginAs('user', 's@test.com');
    await hold(student.agent, event).expect(200);
    await Event.updateOne(scoped(event.eventId), { registrationClosesAt: new Date(Date.now() - 1000) });

    const res = await student.agent
      .post('/api/bookings/checkout')
      .send({ eventId: event.eventId, seatIds: [String(event.seats[0]._id)] })
      .expect(403);
    expect(res.body.reason).toBe('registration_closed');
    expect(await Booking.countDocuments()).toBe(0);
  });

  test('the window must make sense', async () => {
    const bad = [
      { registrationOpensAt: at(2 * HOUR), registrationClosesAt: at(HOUR) }, // opens after it closes
      { registrationClosesAt: at(48 * HOUR) }, // closes after the event starts (in 24 h)
      { registrationOpensAt: at(30 * HOUR) }, // opens after the event starts
      { registrationOpensAt: 'not a date' },
    ];
    for (const change of bad) await organizer.agent.post('/api/events').send(eventData(change)).expect(400);
  });
});

// ---- Status ----

describe('event status', () => {
  test('a draft is visible only to its organizer, everywhere', async () => {
    const draft = await createEvent({ status: 'draft' });
    const student = await loginAs('user', 's@test.com');
    const otherOrganizer = await loginAs('organizer', 'org2@test.com');

    for (const agent of [student.agent, otherOrganizer.agent]) {
      await agent.get(`/api/events/${draft.eventId}`).expect(404);
      await agent.get(`/api/events/${draft.eventId}/seats`).expect(404);
      await hold(agent, draft).expect(404);
    }
    await request(app).get(`/api/events/${draft.eventId}`).set('X-University', 'TU').expect(404);
    expect((await student.agent.get('/api/events').expect(200)).body.events).toEqual([]);

    await organizer.agent.get(`/api/events/${draft.eventId}`).expect(200);
    const mine = await organizer.agent.get('/api/events/mine').expect(200);
    expect(mine.body.events.map((e) => [e._id, e.status])).toEqual([[draft.eventId, 'draft']]);
    // Not even the organizer can hold seats in a draft.
    const res = await hold(organizer.agent, draft).expect(409);
    expect(res.body.reason).toBe('draft');
  });

  test('a new event is a draft unless published', async () => {
    const { status, ...withoutStatus } = eventData();
    const res = await organizer.agent.post('/api/events').send(withoutStatus).expect(201);
    expect(res.body.event.status).toBe('draft');
    await organizer.agent.post('/api/events').send(eventData({ status: 'cancelled' })).expect(400);
  });

  test('cancelling releases holds, cancels pending bookings, and then nothing can be held', async () => {
    const event = await createEvent();
    const student = await loginAs('user', 's@test.com');
    await holdSeats(student.agent, event.eventId, [event.seats[0]]);
    await hold(student.agent, event, 1).expect(200);
    await student.agent.post('/api/bookings/checkout').send({ eventId: event.eventId, seatIds: [String(event.seats[1]._id)] }).expect(201);

    await organizer.agent.put(`/api/events/${event.eventId}`).send(eventData({ rows: 1, seatsPerRow: 4, status: 'cancelled' })).expect(200);

    expect(await Seat.countDocuments({ event: event.eventId, status: 'held' })).toBe(0);
    expect((await Booking.findOne({ event: event.eventId })).status).toBe('cancelled');
    const res = await hold(student.agent, event, 2).expect(409);
    expect(res.body).toMatchObject({ message: 'This event was cancelled', reason: 'cancelled' });
    // Still visible by link, so people can see it was cancelled, but not listed.
    expect((await student.agent.get(`/api/events/${event.eventId}`).expect(200)).body.event.status).toBe('cancelled');
    expect((await student.agent.get('/api/events').expect(200)).body.events).toEqual([]);
  });

  test('an event with confirmed bookings cannot be cancelled yet', async () => {
    const event = await createEvent();
    const student = await loginAs('user', 's@test.com');
    await holdSeats(student.agent, event.eventId, [event.seats[0]]);
    const checkout = await student.agent.post('/api/bookings/checkout').send({ eventId: event.eventId, seatIds: [String(event.seats[0]._id)] }).expect(201);
    await student.agent.post(`/api/bookings/${checkout.body.booking.id}/pay`).send({ outcome: 'success' }).expect(200);

    const res = await organizer.agent.put(`/api/events/${event.eventId}`).send(eventData({ rows: 1, seatsPerRow: 4, status: 'cancelled' })).expect(409);
    expect(res.body.message).toMatch(/confirmed bookings/);
    expect((await Event.findOne(scoped(event.eventId))).status).toBe('published');
  });

  test('only allowed status changes', async () => {
    const event = await createEvent();
    const put = (status) => organizer.agent.put(`/api/events/${event.eventId}`).send(eventData({ rows: 1, seatsPerRow: 4, status }));
    await put('draft').expect(409); // published -> draft
    await put('cancelled').expect(200);
    await put('published').expect(409); // cancelled -> published
  });
});

// ---- Signup ----

describe('signup', () => {
  beforeEach(ensureTestUniversity);
  const base = () => ({
    name: 'Asha',
    email: 'asha@test.com',
    password: PASSWORD,
    universityId: String(TEST_UNIVERSITY_ID),
    roleType: 'student',
    school: 'ENG',
    year: 1,
  });
  const register = (body) => request(app).post('/api/auth/register').send(body);

  test('students need a year; faculty and staff must not have one', async () => {
    await register({ ...base(), year: undefined }).expect(400);
    await register({ ...base(), year: 7 }).expect(400);
    await register({ ...base(), roleType: 'faculty', year: 2 }).expect(400);
    const res = await register({ ...base(), roleType: 'faculty', year: undefined }).expect(201);
    expect(res.body.user).toMatchObject({ roleType: 'faculty', year: null });
  });

  test('the university and school must exist', async () => {
    await register({ ...base(), universityId: '507f1f77bcf86cd799439011' }).expect(400);
    await register({ ...base(), universityId: 'not-an-id' }).expect(400);
    await register({ ...base(), school: 'NOPE' }).expect(400);
    await register({ ...base(), roleType: 'alien' }).expect(400);
    expect(await User.countDocuments()).toBe(1); // only the organizer from beforeEach
  });

  test('an email domain is enforced only when the university has one', async () => {
    await register(base()).expect(201); // Test University has none
    await University.updateOne({ _id: TEST_UNIVERSITY_ID }, { emailDomain: 'tu.edu' });
    const res = await register({ ...base(), email: 'ravi@gmail.com' }).expect(400);
    expect(res.body.message).toBe('Use your @tu.edu email address');
    await register({ ...base(), email: 'ravi@tu.edu' }).expect(201);
  });

  test('the university list shows only universities in the database', async () => {
    const res = await request(app).get('/api/universities').expect(200);
    expect(res.body.universities.map((u) => u.shortCode)).toEqual(['TU']);
  });
});

// ---- The rule as a plain function ----

test('whyNotEligible: the window comes first, and an unset window is open', () => {
  const now = new Date('2027-01-10T10:00:00Z');
  const event = { eligibility: { openTo: 'students', schools: [], years: [] } };
  const faculty = { roleType: 'faculty' };
  expect(whyNotEligible({ ...event, registrationClosesAt: new Date('2027-01-09T00:00:00Z') }, faculty, now).reason).toBe('registration_closed');
  expect(whyNotEligible(event, faculty, now).reason).toBe('students_only');
  expect(whyNotEligible(event, { roleType: 'student' }, now)).toBeNull();
  expect(whyNotEligible({ ...event, registrationOpensAt: new Date('2027-01-11T04:30:00Z') }, faculty, now).message)
    .toBe('Registration opens on 11 Jan 2027, 10:00 am'); // India time
});
