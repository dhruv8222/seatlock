// A logged-out visitor's chosen university, kept in this browser.
// Logged-in users never need this: the server knows their university.
const KEY = 'seatlock.university';

export function getChosenUniversity() {
  try {
    return JSON.parse(localStorage.getItem(KEY)); // { shortCode, name, logoUrl, schools } or null
  } catch {
    return null;
  }
}

export function chooseUniversity({ shortCode, name, logoUrl = null, schools = [] }) {
  localStorage.setItem(KEY, JSON.stringify({ shortCode, name, logoUrl, schools }));
}

export function forgetUniversity() {
  localStorage.removeItem(KEY);
}

// The university whose events this viewer sees: their own when logged in,
// otherwise the one they chose. Every event shown belongs to it.
export function viewerUniversity(user) {
  return user?.university ?? getChosenUniversity();
}
