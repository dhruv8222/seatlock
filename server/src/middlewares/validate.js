const { AppError } = require('./errorHandler');
const { CATEGORIES, OPEN_TO, STATUSES } = require('../models/Event');
const { ROLE_TYPES } = require('../models/User');
const { COMMUNITY_TYPES, cleanName } = require('../models/Community');

// Each validator replaces req.body with only the fields we expect.
// Extra fields such as "role" or "organizer" are dropped here.
// Checking for real strings also blocks NoSQL injection like
// { "email": { "$gt": "" } }.

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanString(value, field, { min = 0, max }) {
  if (typeof value !== 'string') throw new AppError(400, `${field} must be text`);
  const text = value.trim();
  if (text.length < min) {
    const message = min === 1 ? `${field} is required` : `${field} must be at least ${min} characters`;
    throw new AppError(400, message);
  }
  if (text.length > max) throw new AppError(400, `${field} must be at most ${max} characters`);
  return text;
}

function cleanInteger(value, field, { min, max }) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new AppError(400, `${field} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

function cleanEmail(value) {
  const email = cleanString(value, 'Email', { min: 1, max: 254 }).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new AppError(400, 'Email is not valid');
  return email;
}

function cleanNewPassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw new AppError(400, 'Password must be at least 8 characters');
  }
  // bcrypt silently ignores everything after 72 bytes.
  if (Buffer.byteLength(value) > 72) throw new AppError(400, 'Password is too long');
  return value;
}

function cleanFutureDate(value, field) {
  const date = new Date(typeof value === 'string' ? value : NaN);
  if (Number.isNaN(date.getTime())) throw new AppError(400, `${field} must be a valid date`);
  if (date <= new Date()) throw new AppError(400, `${field} must be in the future`);
  return date;
}

function cleanChoice(value, field, choices) {
  if (!choices.includes(value)) throw new AppError(400, `${field} must be one of: ${choices.join(', ')}`);
  return value;
}

// Only checks the shape. authService checks the university and school exist.
function validateRegister(req, res, next) {
  const body = req.body || {};
  if (!isObjectId(body.universityId)) throw new AppError(400, 'Choose your university');
  const roleType = cleanChoice(body.roleType, 'Role type', ROLE_TYPES);
  const school = cleanString(body.school, 'School or department', { min: 1, max: 20 }).toUpperCase();
  let year;
  if (roleType === 'student') {
    year = cleanInteger(body.year, 'Year', { min: 1, max: 6 });
  } else if (body.year !== undefined && body.year !== null && body.year !== '') {
    throw new AppError(400, 'Only students have a year');
  }
  req.body = {
    name: cleanString(body.name, 'Name', { min: 1, max: 80 }),
    email: cleanEmail(body.email),
    password: cleanNewPassword(body.password),
    universityId: body.universityId,
    roleType,
    school,
    year,
  };
  next();
}

// PATCH /api/me. Every field is optional; a field left out doesn't change.
// userService checks the school against the user's own university and the
// year against their role type.
const PROFILE_FIELDS = ['name', 'school', 'year'];

function validateProfile(req, res, next) {
  const body = req.body || {};
  if (typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Send the fields to change');
  const locked = ['university', 'universityId', 'role', 'roleType'].filter((field) => field in body);
  if (locked.length) {
    throw new AppError(400, "University, role and role type can't be changed here", { fields: locked });
  }
  const unknown = Object.keys(body).filter((field) => !PROFILE_FIELDS.includes(field));
  if (unknown.length) throw new AppError(400, `Unknown field: ${unknown.join(', ')}`);
  if (Object.keys(body).length === 0) throw new AppError(400, 'Send the fields to change');

  const changes = {};
  if ('name' in body) changes.name = cleanString(body.name, 'Name', { min: 1, max: 80 });
  if ('school' in body) changes.school = cleanString(body.school, 'School or department', { min: 1, max: 20 }).toUpperCase();
  if ('year' in body) changes.year = cleanInteger(body.year, 'Year', { min: 1, max: 6 });
  req.body = changes;
  next();
}

function validateLogin(req, res, next) {
  const body = req.body || {};
  if (typeof body.password !== 'string' || !body.password) {
    throw new AppError(400, 'Password is required');
  }
  req.body = { email: cleanEmail(body.email), password: body.password };
  next();
}

// Optional: missing, null or '' means "not set".
function cleanOptionalDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(typeof value === 'string' ? value : NaN);
  if (Number.isNaN(date.getTime())) throw new AppError(400, `${field} must be a valid date`);
  return date;
}

function cleanOptionalHttpsUrl(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const text = cleanString(value, field, { max: 500 });
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new AppError(400, `${field} must be a web address`);
  }
  if (url.protocol !== 'https:') throw new AppError(400, `${field} must start with https://`);
  return url.href;
}

function cleanEligibility(value = {}) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError(400, 'Eligibility is not valid');
  }
  const openTo = cleanChoice(value.openTo ?? 'all', 'Open to', OPEN_TO);
  const schools = value.schools ?? [];
  const years = value.years ?? [];
  if (!Array.isArray(schools) || schools.length > 30) throw new AppError(400, 'Schools must be a list');
  if (!Array.isArray(years)) throw new AppError(400, 'Years must be a list');
  const cleanSchools = [...new Set(schools.map((code) => cleanString(code, 'School', { min: 1, max: 20 }).toUpperCase()))];
  const cleanYears = [...new Set(years.map((year) => cleanInteger(year, 'Year', { min: 1, max: 6 })))].sort();
  if (cleanYears.length && openTo === 'faculty_staff') {
    throw new AppError(400, 'Years only apply to students');
  }
  return { openTo, schools: cleanSchools, years: cleanYears };
}

function validateEvent(req, res, next) {
  const body = req.body || {};
  const startsAt = cleanFutureDate(body.startsAt, 'Start time');
  const registrationOpensAt = cleanOptionalDate(body.registrationOpensAt, 'Registration opens');
  const registrationClosesAt = cleanOptionalDate(body.registrationClosesAt, 'Registration closes');
  if (registrationOpensAt && registrationClosesAt && registrationOpensAt >= registrationClosesAt) {
    throw new AppError(400, 'Registration must open before it closes');
  }
  if (registrationClosesAt && registrationClosesAt > startsAt) {
    throw new AppError(400, 'Registration must close by the time the event starts');
  }
  if (registrationOpensAt && registrationOpensAt >= startsAt) {
    throw new AppError(400, 'Registration must open before the event starts');
  }
  if (!isObjectId(body.community)) throw new AppError(400, 'Choose the community organizing this event');

  req.body = {
    title: cleanString(body.title, 'Title', { min: 1, max: 120 }),
    description: cleanString(body.description ?? '', 'Description', { max: 2000 }),
    venue: cleanString(body.venue, 'Venue', { min: 1, max: 200 }),
    startsAt,
    pricePaise: cleanInteger(body.pricePaise, 'Price in paise', { min: 0, max: 10000000 }),
    // 26 rows so each row can be a letter, A to Z.
    rows: cleanInteger(body.rows, 'Rows', { min: 1, max: 26 }),
    seatsPerRow: cleanInteger(body.seatsPerRow, 'Seats per row', { min: 1, max: 50 }),
    maxSeatsPerUser: cleanInteger(body.maxSeatsPerUser ?? 6, 'Seat limit per person', { min: 1, max: 6 }),
    community: body.community,
    category: cleanChoice(body.category ?? 'other', 'Category', CATEGORIES),
    eligibility: cleanEligibility(body.eligibility),
    coverImageUrl: cleanOptionalHttpsUrl(body.coverImageUrl, 'Cover image'),
    registrationOpensAt,
    registrationClosesAt,
    status: cleanChoice(body.status ?? 'draft', 'Status', STATUSES),
  };
  next();
}

function isObjectId(value) {
  return typeof value === 'string' && OBJECT_ID_PATTERN.test(value);
}

// Only seat ids and the event. Any price sent by the client is dropped here.
function validateCheckout(req, res, next) {
  const { eventId, seatIds } = req.body || {};
  if (!isObjectId(eventId)) throw new AppError(400, 'Event id is not valid');
  if (!Array.isArray(seatIds) || seatIds.length < 1 || seatIds.length > 6) {
    throw new AppError(400, 'Choose between 1 and 6 seats');
  }
  if (!seatIds.every(isObjectId)) throw new AppError(400, 'Seat ids are not valid');
  if (new Set(seatIds.map((id) => id.toLowerCase())).size !== seatIds.length) {
    throw new AppError(400, 'Each seat can only be listed once');
  }
  req.body = { eventId, seatIds };
  next();
}

function validatePayment(req, res, next) {
  const { outcome } = req.body || {};
  if (outcome !== 'success' && outcome !== 'failure') {
    throw new AppError(400, 'Outcome must be "success" or "failure"');
  }
  req.body = { outcome };
  next();
}

// The three fields Razorpay Checkout gives the browser after paying.
function validateRazorpayVerify(req, res, next) {
  const body = req.body || {};
  const fields = {
    orderId: body.razorpay_order_id,
    paymentId: body.razorpay_payment_id,
    signature: body.razorpay_signature,
  };
  for (const value of Object.values(fields)) {
    if (typeof value !== 'string' || value.length < 1 || value.length > 100) {
      throw new AppError(400, 'Payment details are missing');
    }
  }
  req.body = fields;
  next();
}

function validateVolunteer(req, res, next) {
  req.body = { email: cleanEmail((req.body || {}).email) };
  next();
}

// Only checks it is text. The service decides if it is a real code, after
// checking the user may check in for this event.
function validateCheckIn(req, res, next) {
  const { ticketCode } = req.body || {};
  if (typeof ticketCode !== 'string' || ticketCode.length > 100) {
    throw new AppError(400, 'Enter a ticket code');
  }
  req.body = { ticketCode };
  next();
}

function validateCommunity(req, res, next) {
  const body = req.body || {};
  if (typeof body.name !== 'string') throw new AppError(400, 'Enter a community name');
  const name = cleanName(body.name);
  if (name.length < 2 || name.length > 60) throw new AppError(400, 'Community name must be 2 to 60 characters');
  req.body = { name, type: cleanChoice(body.type ?? 'club', 'Community type', COMMUNITY_TYPES) };
  next();
}

// GET /api/communities?q=acm. Express may give an array for ?q=a&q=b.
function validateCommunitySearch(req, res, next) {
  const q = req.query.q ?? '';
  if (typeof q !== 'string' || q.length > 60) throw new AppError(400, 'Search text is not valid');
  next();
}

module.exports = {
  validateCommunity,
  validateCommunitySearch,
  validateVolunteer,
  validateCheckIn,
  validateRegister,
  validateRazorpayVerify,
  validateCheckout,
  validatePayment,
  validateLogin,
  validateProfile,
  validateEvent,
  cleanString,
  cleanEmail,
  cleanNewPassword,
};
