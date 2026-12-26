// A HINT for the screen only: "can I register for this event?".
// It copies the order of server/src/services/eligibility.js, but the
// server still decides when a seat is held, so a wrong hint is harmless.
export function eligibilityHint(event, user, now = new Date()) {
  if (!user) return null; // we don't know who is looking
  const { openTo = 'all', schools = [], years = [] } = event.eligibility ?? {};
  const isStudent = user.roleType === 'student';

  if (event.registrationOpensAt && now < new Date(event.registrationOpensAt)) {
    return { ok: false, text: 'Registration not open yet' };
  }
  if (event.registrationClosesAt && now > new Date(event.registrationClosesAt)) {
    return { ok: false, text: 'Registration closed' };
  }
  if (openTo === 'students' && !isStudent) return { ok: false, text: 'Students only' };
  if (openTo === 'faculty_staff' && !(user.roleType === 'faculty' || user.roleType === 'staff')) {
    return { ok: false, text: 'Faculty and staff only' };
  }
  if (schools.length && !schools.includes(user.school)) return { ok: false, text: 'Not open to your school' };
  if (years.length && !(isStudent && years.includes(user.year))) return { ok: false, text: 'Not open to your year' };
  return { ok: true, text: "You're eligible" };
}
