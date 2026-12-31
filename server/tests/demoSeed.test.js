const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const Community = require('../src/models/Community');
const Event = require('../src/models/Event');
const Seat = require('../src/models/Seat');
const User = require('../src/models/User');
const { ensureDefaults } = require('../src/services/migrationService');
const { seedDemo } = require('../src/services/demoSeedService');

const ORGANIZER = 'organizer@bennett.test';

// The organizer `npm run seed` would create, in Bennett University.
async function seedOrganizer() {
  const { university, community } = await ensureDefaults();
  await User.create({
    name: 'Demo Organizer', email: ORGANIZER, passwordHash: await bcrypt.hash('password123', 4),
    role: 'organizer', university: university._id, roleType: 'staff', communities: [community._id],
  });
  return university;
}

async function logIn(email, password) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  return { agent, status: res.status };
}

const counts = async () => ({
  communities: await Community.countDocuments(),
  events: await Event.countDocuments({}).setOptions({ allUniversities: true }),
  seats: await Seat.countDocuments(),
  users: await User.countDocuments(),
});

describe('npm run seed:demo', () => {
  test('creates communities, published events of every kind, and two students who can log in', async () => {
    const university = await seedOrganizer();
    const now = new Date();
    const result = await seedDemo({ organizerEmail: ORGANIZER, now });

    expect(result.communities.map((c) => c.created)).toEqual([true, true, true]);
    expect(result.events).toHaveLength(7);
    expect(result.events.every((e) => e.created)).toBe(true);

    const events = await Event.find({ university: university._id });
    expect(events).toHaveLength(7);
    expect(events.every((e) => e.status === 'published')).toBe(true);
    const categories = new Set(events.map((e) => e.category));
    for (const category of ['convocation', 'guest_lecture', 'cultural', 'hackathon', 'workshop']) {
      expect(categories).toContain(category);
    }
    // A mix of free and paid, some with eligibility limits.
    expect(events.some((e) => e.pricePaise === 0)).toBe(true);
    expect(events.some((e) => e.pricePaise > 0)).toBe(true);
    expect(events.some((e) => e.eligibility.schools.length || e.eligibility.years.length)).toBe(true);
    // All in the next few weeks, and each has all its seats.
    for (const event of events) {
      expect(event.startsAt > now).toBe(true);
      expect(event.startsAt - now).toBeLessThan(35 * 24 * 60 * 60 * 1000);
      expect(await Seat.countDocuments({ event: event._id })).toBe(event.rows * event.seatsPerRow);
    }
    // The organizer runs the new communities, so the events show as theirs.
    const organizer = await User.findOne({ email: ORGANIZER });
    expect(organizer.communities).toHaveLength(4); // General + 3

    expect(result.students).toHaveLength(2);
    for (const student of result.students) {
      expect(student.created).toBe(true);
      expect(student.password).toMatch(/^[\w-]{12}$/); // random, printed once
      expect((await logIn(student.email, student.password)).status).toBe(200);
    }
  });

  test('running it again creates nothing, keeps passwords and leaves holds alone', async () => {
    await seedOrganizer();
    const first = await seedDemo({ organizerEmail: ORGANIZER });
    const aarav = first.students[0];
    const { agent } = await logIn(aarav.email, aarav.password);
    const event = await Event.findOne({ title: 'Rang Utsav: Cultural Night', university: first.university._id });
    const seat = await Seat.findOne({ event: event._id, label: 'A1' });
    await agent.post(`/api/events/${event._id}/seats/${seat._id}/hold`).expect(200);
    const before = await counts();

    const second = await seedDemo({ organizerEmail: ORGANIZER });

    expect([...second.communities, ...second.events, ...second.students].some((x) => x.created)).toBe(false);
    expect(second.students.every((s) => s.password === null)).toBe(true); // not shown again
    expect(await counts()).toEqual(before);
    expect((await Seat.findById(seat._id)).status).toBe('held');
    expect((await logIn(aarav.email, aarav.password)).status).toBe(200); // same password
  });

  test('SEED_DEMO_PASSWORD sets the password, also for accounts that already exist', async () => {
    await seedOrganizer();
    await seedDemo({ organizerEmail: ORGANIZER });
    const result = await seedDemo({ organizerEmail: ORGANIZER, password: 'demo-pass-123' });
    for (const student of result.students) {
      expect(student.password).toBe('from SEED_DEMO_PASSWORD'); // the value itself is never echoed
      expect((await logIn(student.email, 'demo-pass-123')).status).toBe(200);
    }
  });

  test('the eligibility limits are real: each student can book some events and not others', async () => {
    await seedOrganizer();
    const { students, university } = await seedDemo({ organizerEmail: ORGANIZER });
    const [aarav, diya] = await Promise.all(students.map((s) => logIn(s.email, s.password)));
    const hold = async (who, title) => {
      const event = await Event.findOne({ title, university: university._id });
      const seat = await Seat.findOne({ event: event._id, status: 'available' });
      return (await who.agent.post(`/api/events/${event._id}/seats/${seat._id}/hold`)).status;
    };

    // Aarav: SCSET, 2nd year. Diya: SOM, 4th year.
    expect(await hold(aarav, 'Workshop: Git and GitHub from Zero')).toBe(200); // years 1-2
    expect(await hold(diya, 'Workshop: Git and GitHub from Zero')).toBe(403);
    expect(await hold(diya, 'Convocation 2027: Graduating Batch')).toBe(200); // year 4
    expect(await hold(aarav, 'Convocation 2027: Graduating Batch')).toBe(403);
    expect(await hold(aarav, 'Guest Lecture: Building Reliable AI Systems')).toBe(200); // SAI + SCSET
    expect(await hold(diya, 'Design Thinking Workshop')).toBe(200); // SOD + SOM
  });

  test('needs the organizer from npm run seed, and creates nothing without one', async () => {
    await ensureDefaults();
    await expect(seedDemo({ organizerEmail: ORGANIZER })).rejects.toThrow('Run `npm run seed` first');
    await expect(seedDemo({ organizerEmail: undefined })).rejects.toThrow('Run `npm run seed` first');
    expect(await Seat.countDocuments()).toBe(0);
    expect(await User.countDocuments()).toBe(0);
  });
});
