// Demo data for Bennett University: communities, published events and two
// student accounts. Used only by `npm run seed:demo`, never automatically.
//
// Idempotent: everything is found by its name, title or email first and
// only created when missing, so running it again creates nothing new and
// never touches bookings. Events are created with the same service as the
// app (eventService.createEvent), so they get their seats the normal way.
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const Community = require('../models/Community');
const Event = require('../models/Event');
const User = require('../models/User');
const { ensureDefaults } = require('./migrationService');
const { createEvent } = require('./eventService');

const COMMUNITIES = [
  { key: 'academic', name: 'Office of Academic Affairs', type: 'department' },
  { key: 'coding', name: 'Coding Club', type: 'club' },
  { key: 'cultural', name: 'Cultural Committee', type: 'society' },
];

// Fictional people on a reserved domain (.test never receives email).
const STUDENTS = [
  { name: 'Aarav Mehta', email: 'aarav.demo@seatlock.test', school: 'SCSET', year: 2 },
  { name: 'Diya Kapur', email: 'diya.demo@seatlock.test', school: 'SOM', year: 4 },
];

// A time in India (UTC+05:30), `days` from today.
function istDate(days, hour, minute = 0, from = new Date()) {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour - 5, minute - 30, 0, 0);
  return d;
}

const ALL = { openTo: 'all', schools: [], years: [] };

function demoEvents(now) {
  return [
    {
      community: 'academic',
      title: 'Convocation 2027: Graduating Batch',
      category: 'convocation',
      description: 'The graduation ceremony for final-year students. Each graduate may bring two guests. Please arrive 45 minutes early for robe collection.',
      venue: 'Main Auditorium',
      startsAt: istDate(26, 10, 0, now),
      pricePaise: 0,
      rows: 12, seatsPerRow: 20, maxSeatsPerUser: 3,
      eligibility: { openTo: 'students', schools: [], years: [4] },
    },
    {
      community: 'academic',
      title: 'Guest Lecture: Building Reliable AI Systems',
      category: 'guest_lecture',
      description: 'An industry researcher on testing, monitoring and failure modes of machine learning systems in production, followed by Q&A.',
      venue: 'Seminar Hall A',
      startsAt: istDate(6, 15, 0, now),
      pricePaise: 0,
      rows: 8, seatsPerRow: 15, maxSeatsPerUser: 2,
      eligibility: { openTo: 'all', schools: ['SAI', 'SCSET'], years: [] },
    },
    {
      community: 'cultural',
      title: 'Rang Utsav: Cultural Night',
      category: 'cultural',
      description: 'Dance, theatre and music performances by student clubs from every school, with food stalls on the lawn.',
      venue: 'Open Air Theatre',
      startsAt: istDate(13, 18, 30, now),
      pricePaise: 14900,
      rows: 15, seatsPerRow: 24, maxSeatsPerUser: 6,
      eligibility: ALL,
    },
    {
      community: 'coding',
      title: 'HackNight: 24-hour Hackathon',
      category: 'hackathon',
      description: 'Build anything in 24 hours, in teams of up to four. Meals, Wi-Fi and mentors provided. Book one seat per team member.',
      venue: 'Innovation Lab, Block C',
      startsAt: istDate(20, 9, 0, now),
      pricePaise: 19900,
      rows: 6, seatsPerRow: 12, maxSeatsPerUser: 4,
      eligibility: { openTo: 'students', schools: [], years: [] },
    },
    {
      community: 'coding',
      title: 'Workshop: Git and GitHub from Zero',
      category: 'workshop',
      description: 'A hands-on session for first and second years: commits, branches, pull requests and fixing merge conflicts. Bring a laptop.',
      venue: 'Computer Lab 2',
      startsAt: istDate(4, 14, 0, now),
      pricePaise: 0,
      rows: 4, seatsPerRow: 10, maxSeatsPerUser: 1,
      eligibility: { openTo: 'students', schools: [], years: [1, 2] },
    },
    {
      community: 'academic',
      title: 'Design Thinking Workshop',
      category: 'workshop',
      description: 'A three-hour studio on user research, prototyping and testing ideas, run jointly for design and management students.',
      venue: 'Design Studio 1',
      startsAt: istDate(10, 11, 0, now),
      pricePaise: 4900,
      rows: 5, seatsPerRow: 8, maxSeatsPerUser: 2,
      eligibility: { openTo: 'all', schools: ['SOD', 'SOM'], years: [] },
    },
    {
      community: 'cultural',
      title: 'Unplugged: Acoustic Music Night',
      category: 'music_night',
      description: 'An evening of acoustic sets by student bands and solo artists. Open to everyone on campus.',
      venue: 'Central Courtyard',
      startsAt: istDate(17, 19, 0, now),
      pricePaise: 9900,
      rows: 10, seatsPerRow: 16, maxSeatsPerUser: 4,
      eligibility: ALL,
    },
  ];
}

// Found by name (the same nameKey the unique index uses), else created.
async function ensureCommunity(university, organizer, { name, type }) {
  const found = await Community.findOne({ university: university._id, nameKey: Community.nameKeyOf(name) });
  if (found) return { community: found, created: false };
  const community = await Community.create({ name, type, university: university._id, createdBy: organizer._id });
  return { community, created: true };
}

// password: the one to set, or null to make a random one for NEW accounts.
// Existing accounts keep theirs unless a password is given.
async function ensureStudent(university, student, password) {
  const existing = await User.findOne({ email: student.email });
  if (existing && existing.role !== 'user') {
    throw new Error(`${student.email} already exists as "${existing.role}", not a demo student`);
  }
  if (existing) {
    if (password) await User.updateOne({ _id: existing._id }, { passwordHash: await bcrypt.hash(password, 10) });
    return { user: existing, created: false, password: password ? 'from SEED_DEMO_PASSWORD' : null };
  }
  const chosen = password ?? crypto.randomBytes(9).toString('base64url'); // 12 characters
  const user = await User.create({
    ...student,
    passwordHash: await bcrypt.hash(chosen, 10),
    role: 'user',
    university: university._id,
    roleType: 'student',
  });
  return { user, created: true, password: password ? 'from SEED_DEMO_PASSWORD' : chosen };
}

async function seedDemo({ organizerEmail, password = null, now = new Date() }) {
  const { university } = await ensureDefaults();

  const organizer = organizerEmail && (await User.findOne({ email: organizerEmail.toLowerCase() }));
  if (!organizer || organizer.role !== 'organizer') {
    throw new Error('No organizer found for SEED_ORGANIZER_EMAIL. Run `npm run seed` first.');
  }

  const communities = {};
  const communityResults = [];
  for (const spec of COMMUNITIES) {
    const result = await ensureCommunity(university, organizer, spec);
    communities[spec.key] = result.community;
    communityResults.push({ name: result.community.name, created: result.created });
  }
  // The organizer runs all three, so the events show in their dashboard.
  await User.updateOne(
    { _id: organizer._id },
    { $addToSet: { communities: { $each: Object.values(communities).map((c) => c._id) } } }
  );
  const me = await User.findById(organizer._id);

  const eventResults = [];
  for (const spec of demoEvents(now)) {
    const community = communities[spec.community];
    const existing = await Event.findOne({ university: university._id, title: spec.title });
    if (existing) {
      eventResults.push({ event: existing, communityName: community.name, created: false });
      continue;
    }
    const event = await createEvent({ ...spec, community: community._id, status: 'published' }, me);
    eventResults.push({ event, communityName: community.name, created: true });
  }

  const studentResults = [];
  for (const student of STUDENTS) {
    const result = await ensureStudent(university, student, password);
    studentResults.push({ ...student, created: result.created, password: result.password });
  }

  return { university, organizer: me, communities: communityResults, events: eventResults, students: studentResults };
}

module.exports = { seedDemo, demoEvents, COMMUNITIES, STUDENTS };
