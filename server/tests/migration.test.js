const mongoose = require('mongoose');
const Community = require('../src/models/Community');
const Event = require('../src/models/Event');
const University = require('../src/models/University');
const User = require('../src/models/User');
const { migrateToUniversities } = require('../src/services/migrationService');
const { DEFAULT_UNIVERSITY, FORMER_SCHOOL_CODES } = require('../src/config/universities');

// Documents as they were before stage 7A: written straight to the
// collections, because the new schemas would refuse them.
async function insertLegacyData() {
  const users = mongoose.connection.collection('users');
  const events = mongoose.connection.collection('events');
  const organizerId = new mongoose.Types.ObjectId();
  await users.insertMany([
    { _id: organizerId, name: 'Old Organizer', email: 'org@old.test', passwordHash: 'x', role: 'organizer' },
    { name: 'Old User', email: 'user@old.test', passwordHash: 'x', role: 'user' },
  ]);
  const { insertedIds } = await events.insertMany([
    { title: 'Old Fest', venue: 'Hall', startsAt: new Date(Date.now() + 864e5), pricePaise: 0, rows: 1, seatsPerRow: 2, organizer: organizerId },
    { title: 'Old Talk', venue: 'Room 1', startsAt: new Date(Date.now() + 864e5), pricePaise: 100, rows: 1, seatsPerRow: 2, organizer: organizerId },
  ]);
  return { organizerId, eventIds: Object.values(insertedIds) };
}

test('puts old users, organizers and events in Bennett University; a second run changes nothing', async () => {
  const { organizerId, eventIds } = await insertLegacyData();

  const first = await migrateToUniversities();
  expect(first.changed).toEqual({
    communityNameKeys: 0,
    usersSchoolMoved: 0,
    usersSchoolCleared: 0,
    eventsSchoolMoved: 0,
    users: 2,
    organizers: 1,
    eventUniversity: 2,
    eventCommunity: 2,
    eventStatus: 2,
    eventCategory: 2,
    eventOpenTo: 2,
  });

  const bu = await University.findOne({ shortCode: 'BU' });
  expect(bu.name).toBe('Bennett University');
  expect(bu.logoUrl).toBeUndefined();
  expect(bu.emailDomain).toBeUndefined();
  expect(bu.schools.map((s) => s.code)).toEqual(DEFAULT_UNIVERSITY.schools.map((s) => s.code));
  const general = await Community.findOne({ university: bu._id, name: 'General' });

  for (const user of await User.find()) expect(String(user.university)).toBe(String(bu._id));
  expect((await User.findById(organizerId)).communities.map(String)).toEqual([String(general._id)]);
  for (const id of eventIds) {
    const event = await Event.findOne({ _id: id, university: bu._id });
    expect(event).toMatchObject({ status: 'published', category: 'other', eligibility: { openTo: 'all' } });
    expect(String(event.community)).toBe(String(general._id));
  }

  // An organizer moves one event back to draft. Running again keeps that.
  await Event.updateOne({ _id: eventIds[0], university: bu._id }, { status: 'draft' });
  const second = await migrateToUniversities();
  expect(Object.values(second.changed).every((n) => n === 0)).toBe(true);
  expect((await Event.findOne({ _id: eventIds[0], university: bu._id })).status).toBe('draft');
  expect(await University.countDocuments()).toBe(1);
  expect(await Community.countDocuments()).toBe(1);
});

test('the school list in config/universities.js is copied on every run', async () => {
  await migrateToUniversities();
  await University.updateOne({ shortCode: 'BU' }, { schools: [{ code: 'X', name: 'Edited in the database' }] });
  await migrateToUniversities();
  const bu = await University.findOne({ shortCode: 'BU' });
  expect(bu.schools.map((s) => s.code)).toEqual(DEFAULT_UNIVERSITY.schools.map((s) => s.code));
});

test("Bennett University's real schools, with unique short codes", () => {
  expect(DEFAULT_UNIVERSITY.schools.map((s) => s.code)).toEqual(['SAI', 'SCSET', 'SEAS', 'SOM', 'SOL', 'TSOM', 'SOLA', 'SOD']);
  expect(DEFAULT_UNIVERSITY.schools.some((s) => /placeholder/i.test(s.name))).toBe(false);
  // Every former code points at a current one.
  const codes = DEFAULT_UNIVERSITY.schools.map((s) => s.code);
  for (const newCode of Object.values(FORMER_SCHOOL_CODES)) expect(codes).toContain(newCode);
});

describe('replacing the placeholder schools', () => {
  const PLACEHOLDERS = ['ENG', 'MGMT', 'LAW', 'MEDIA', 'LIBARTS', 'SCI'].map((code) => ({ code, name: `[Placeholder] ${code}` }));

  // The database as stage 7A left it: Bennett with placeholder schools.
  async function placeholderData() {
    const bu = await University.create({ name: 'Bennett University', shortCode: 'BU', schools: PLACEHOLDERS });
    const general = await Community.create({ name: 'General', type: 'other', university: bu._id });
    const base = { passwordHash: 'x', role: 'user', university: bu._id, roleType: 'student', year: 1 };
    await User.create([
      { ...base, name: 'Law', email: 'law@test.com', school: 'LAW' },
      { ...base, name: 'Media', email: 'media@test.com', school: 'MEDIA' },
      { ...base, name: 'Eng', email: 'eng@test.com', school: 'ENG' },
      { ...base, name: 'Sci', email: 'sci@test.com', school: 'SCI' },
      { ...base, name: 'None', email: 'none@test.com', school: undefined },
    ]);
    const event = (title, schools) => ({
      title, venue: 'Hall', startsAt: new Date(Date.now() + 864e5), pricePaise: 0, rows: 1, seatsPerRow: 1,
      organizer: new mongoose.Types.ObjectId(), university: bu._id, community: general._id, status: 'published',
      eligibility: { openTo: 'all', schools, years: [] },
    });
    const [mixed, engOnly, open] = await Event.create([
      event('Mixed', ['LAW', 'ENG', 'MGMT']),
      event('Eng only', ['ENG']),
      event('Open', []),
    ]);
    return { bu, mixed, engOnly, open };
  }
  const schoolOf = async (email) => (await User.findOne({ email })).school;

  test('users on renamed codes are moved; codes with no clear match are cleared', async () => {
    await placeholderData();
    const { changed } = await migrateToUniversities();
    expect(changed).toMatchObject({ usersSchoolMoved: 2, usersSchoolCleared: 2 });

    expect(await schoolOf('law@test.com')).toBe('SOL');
    expect(await schoolOf('media@test.com')).toBe('TSOM');
    expect(await schoolOf('eng@test.com')).toBeUndefined();
    expect(await schoolOf('sci@test.com')).toBeUndefined();
    expect(await schoolOf('none@test.com')).toBeUndefined();

    const valid = DEFAULT_UNIVERSITY.schools.map((s) => s.code);
    expect(await User.countDocuments({ school: { $exists: true, $nin: valid } })).toBe(0);
  });

  test('events: old codes replaced, unknown ones dropped, but a restricted event is never opened to all', async () => {
    const { bu, mixed, engOnly, open } = await placeholderData();
    const result = await migrateToUniversities();
    expect(result.changed.eventsSchoolMoved).toBe(1);
    expect(result.eventsToCheck).toEqual([String(engOnly._id)]);

    const find = (e) => Event.findOne({ _id: e._id, university: bu._id });
    expect((await find(mixed)).eligibility.schools).toEqual(['SOL', 'SOM']);
    expect((await find(engOnly)).eligibility.schools).toEqual(['ENG']); // still restricted: nobody, not everybody
    expect((await find(open)).eligibility.schools).toEqual([]);
  });

  test('running it again changes nothing', async () => {
    await placeholderData();
    await migrateToUniversities();
    const again = await migrateToUniversities();
    expect(Object.values(again.changed).every((n) => n === 0)).toBe(true);
    expect((await University.findOne({ shortCode: 'BU' })).schools.map((s) => s.code)).toEqual(DEFAULT_UNIVERSITY.schools.map((s) => s.code));
  });

  test('the organizer seed syncs the list too (it shares ensureDefaults)', async () => {
    await placeholderData();
    const { ensureDefaults } = require('../src/services/migrationService');
    const { schoolCodes } = await ensureDefaults();
    expect(schoolCodes).toMatchObject({ usersMoved: 2, usersCleared: 2 });
    expect(await schoolOf('law@test.com')).toBe('SOL');
  });

  test('a former code is never moved to a code that is not in the list', async () => {
    const { bu } = await placeholderData();
    const { syncSchoolCodes } = require('../src/services/migrationService');
    const university = await University.findOneAndUpdate({ _id: bu._id }, { schools: [{ code: 'SOL', name: 'Law' }] }, { returnDocument: 'after' });
    await syncSchoolCodes(university, { LAW: 'SOL', MEDIA: 'GONE' });
    expect(await schoolOf('law@test.com')).toBe('SOL');
    expect(await schoolOf('media@test.com')).toBeUndefined();
  });
});
