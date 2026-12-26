// ===================================================================
// THE ONE PLACE to edit the seeded university and its schools.
// `npm run migrate:universities` (and the organizer seed) copies these
// into the database every time it runs, so after editing, run it again.
//
// - Change a school's `name` whenever you like.
// - Codes are stored on users and events, so keep them stable. If you
//   ever rename or remove one, add the old code to FORMER_SCHOOL_CODES:
//   the next run moves everyone to the new code. A code that is neither
//   in the list nor in FORMER_SCHOOL_CODES is cleared from users.
// ===================================================================

const DEFAULT_UNIVERSITY = {
  name: 'Bennett University',
  shortCode: 'BU',
  // emailDomain: not set, so any email can sign up (decision for stage 7A).
  // logoUrl: not set.
  schools: [
    { code: 'SAI', name: 'School of Artificial Intelligence' },
    { code: 'SCSET', name: 'School of Computer Science Engineering and Technology' },
    { code: 'SEAS', name: 'School of Engineering and Applied Sciences' },
    { code: 'SOM', name: 'School of Management' },
    { code: 'SOL', name: 'School of Law' },
    { code: 'TSOM', name: 'Times School of Media' },
    { code: 'SOLA', name: 'School of Liberal Arts' },
    { code: 'SOD', name: 'School of Design' },
  ],
};

// Old code -> current code. From the stage 7A placeholders. ENG and SCI
// are left out on purpose: there is no clear match (ENG could be SCSET
// or SEAS), so those users' school is cleared rather than guessed.
const FORMER_SCHOOL_CODES = {
  MGMT: 'SOM',
  LAW: 'SOL',
  MEDIA: 'TSOM',
  LIBARTS: 'SOLA',
};

// Every existing organizer and event is put in this community.
const DEFAULT_COMMUNITY = { name: 'General', type: 'other' };

module.exports = { DEFAULT_UNIVERSITY, DEFAULT_COMMUNITY, FORMER_SCHOOL_CODES };
