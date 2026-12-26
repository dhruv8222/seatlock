const University = require('../models/University');
const { AppError } = require('../middlewares/errorHandler');

// Shown in a fixed time zone, so it doesn't depend on where the server runs.
function formatIST(date) {
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

// Returns null if this user may register for this event now, or
// { reason, message } saying why not. A plain function, easy to test.
// schoolNames: { CODE: 'Name' }, only used to write a clear message.
function whyNotEligible(event, user, now = new Date(), schoolNames = {}) {
  const { registrationOpensAt: opens, registrationClosesAt: closes } = event;
  if (opens && opens > now) {
    return { reason: 'registration_not_open', message: `Registration opens on ${formatIST(opens)}`, opensAt: opens };
  }
  if (closes && closes <= now) {
    return { reason: 'registration_closed', message: `Registration closed on ${formatIST(closes)}`, closedAt: closes };
  }

  const { openTo, schools = [], years = [] } = event.eligibility ?? {};
  const isStudent = user.roleType === 'student';
  if (openTo === 'students' && !isStudent) {
    return { reason: 'students_only', message: 'This event is only for students' };
  }
  // An account from before 7A has no roleType, so it can't prove it is staff.
  if (openTo === 'faculty_staff' && user.roleType !== 'faculty' && user.roleType !== 'staff') {
    return { reason: 'faculty_staff_only', message: 'This event is only for faculty and staff' };
  }
  if (schools.length && !schools.includes(user.school)) {
    const names = schools.map((code) => schoolNames[code] ?? code).join(', ');
    return { reason: 'school_not_eligible', message: `This event is only for: ${names}` };
  }
  if (years.length && !(isStudent && years.includes(user.year))) {
    return { reason: 'year_not_eligible', message: `This event is only for students in year ${[...years].sort().join(', ')}` };
  }
  return null;
}

// Throws 403 with the reason. Used before holding a seat and at checkout.
async function assertEligible(event, user, session = null) {
  let schoolNames = {};
  if (event.eligibility?.schools?.length) {
    const university = await University.findById(event.university).select('schools').session(session);
    schoolNames = Object.fromEntries((university?.schools ?? []).map((s) => [s.code, s.name]));
  }
  const problem = whyNotEligible(event, user, new Date(), schoolNames);
  if (problem) {
    const { message, ...details } = problem;
    throw new AppError(403, message, details);
  }
}

module.exports = { whyNotEligible, assertEligible };
