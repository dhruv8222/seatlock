// A logged-out visitor's chosen university, kept in this browser.
// Logged-in users never need this: the server knows their university.
const KEY = 'seatlock.university';

export function getChosenUniversity() {
  try {
    return JSON.parse(localStorage.getItem(KEY)); // { shortCode, name } or null
  } catch {
    return null;
  }
}

export function chooseUniversity({ shortCode, name }) {
  localStorage.setItem(KEY, JSON.stringify({ shortCode, name }));
}

export function forgetUniversity() {
  localStorage.removeItem(KEY);
}
