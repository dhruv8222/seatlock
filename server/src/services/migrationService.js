const Community = require('../models/Community');
const Event = require('../models/Event');
const University = require('../models/University');
const User = require('../models/User');
const { DEFAULT_UNIVERSITY, DEFAULT_COMMUNITY, FORMER_SCHOOL_CODES } = require('../config/universities');

// Communities made before names were compared case-insensitively have
// no nameKey yet. Returns how many were filled in.
async function fillCommunityNameKeys() {
  const missing = await Community.find({ nameKey: { $exists: false } });
  for (const community of missing) {
    await Community.updateOne({ _id: community._id }, { $set: { nameKey: Community.nameKeyOf(community.name) } });
  }
  return missing.length;
}

// After the school list changes: nobody may keep a code that is no longer
// in the list. Renamed codes are moved to the new code; any other unknown
// code is cleared from users. Running it again changes nothing.
async function syncSchoolCodes(university, formerCodes = FORMER_SCHOOL_CODES) {
  const valid = university.schools.map((s) => s.code);
  const result = { usersMoved: 0, usersCleared: 0, eventsMoved: 0, eventsToCheck: [] };

  // Users: one school each.
  // A typo in FORMER_SCHOOL_CODES is safe: the clearing step below removes it.
  for (const [oldCode, newCode] of Object.entries(formerCodes)) {
    const r = await User.updateMany({ university: university._id, school: oldCode }, { $set: { school: newCode } });
    result.usersMoved += r.modifiedCount;
  }
  const cleared = await User.updateMany(
    { university: university._id, school: { $exists: true, $nin: valid } },
    { $unset: { school: 1 } }
  );
  result.usersCleared = cleared.modifiedCount;

  // Events: a list of schools that may attend. Old codes are replaced.
  const events = await Event.find({ university: university._id, 'eligibility.schools': { $elemMatch: { $nin: valid } } });
  for (const event of events) {
    const codes = event.eligibility.schools
      .map((code) => (valid.includes(code) ? code : formerCodes[code]))
      .filter((code) => valid.includes(code));
    if (codes.length === 0) {
      // Dropping every code would mean "all schools": a restricted event
      // would open to everyone. Leave it for the organizer to fix.
      result.eventsToCheck.push(String(event._id));
      continue;
    }
    await Event.updateOne({ _id: event._id, university: university._id }, { $set: { 'eligibility.schools': [...new Set(codes)] } });
    result.eventsMoved += 1;
  }
  return result;
}

// Creates the default university and community if they are missing, and
// copies the school list from config/universities.js. Safe to run again.
async function ensureDefaults() {
  const { name, shortCode, schools } = DEFAULT_UNIVERSITY;
  const university = await University.findOneAndUpdate(
    { shortCode },
    { $setOnInsert: { name, shortCode }, $set: { schools } }, // the config file is the source of the list
    { upsert: true, returnDocument: 'after' }
  );
  const schoolCodes = await syncSchoolCodes(university);
  // First, so an old "General" without a nameKey is found, not duplicated.
  const communityNameKeys = await fillCommunityNameKeys();
  const community = await Community.findOneAndUpdate(
    { university: university._id, nameKey: Community.nameKeyOf(DEFAULT_COMMUNITY.name) },
    { $setOnInsert: { name: DEFAULT_COMMUNITY.name, type: DEFAULT_COMMUNITY.type } },
    { upsert: true, returnDocument: 'after' }
  );
  return { university, community, communityNameKeys, schoolCodes };
}

// Stage 7A: everything from before universities existed goes to the
// default university. Each step only fills in what is MISSING, so running
// it twice changes nothing, and edits made between runs are kept.
async function migrateToUniversities() {
  const { university, community, communityNameKeys, schoolCodes } = await ensureDefaults();

  // Across every university by design: this is the migration.
  const all = { allUniversities: true };
  const fill = async (Model, field, value, options = {}) =>
    (await Model.updateMany({ [field]: { $exists: false } }, { $set: { [field]: value } }, options)).modifiedCount;

  const changed = {
    communityNameKeys,
    usersSchoolMoved: schoolCodes.usersMoved,
    usersSchoolCleared: schoolCodes.usersCleared,
    eventsSchoolMoved: schoolCodes.eventsMoved,
    users: await fill(User, 'university', university._id),
    organizers: (
      await User.updateMany(
        { role: 'organizer', $or: [{ communities: { $exists: false } }, { communities: { $size: 0 } }] },
        { $set: { communities: [community._id] } }
      )
    ).modifiedCount,
    eventUniversity: await fill(Event, 'university', university._id, all),
    eventCommunity: await fill(Event, 'community', community._id, all),
    eventStatus: await fill(Event, 'status', 'published', all),
    eventCategory: await fill(Event, 'category', 'other', all),
    eventOpenTo: await fill(Event, 'eligibility.openTo', 'all', all),
  };
  return { university, community, changed, eventsToCheck: schoolCodes.eventsToCheck };
}

module.exports = { ensureDefaults, migrateToUniversities, syncSchoolCodes };
