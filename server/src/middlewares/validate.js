const { AppError } = require('./errorHandler');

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

function validateRegister(req, res, next) {
  const body = req.body || {};
  req.body = {
    name: cleanString(body.name, 'Name', { min: 1, max: 80 }),
    email: cleanEmail(body.email),
    password: cleanNewPassword(body.password),
  };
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

function validateEvent(req, res, next) {
  const body = req.body || {};
  req.body = {
    title: cleanString(body.title, 'Title', { min: 1, max: 120 }),
    description: cleanString(body.description ?? '', 'Description', { max: 2000 }),
    venue: cleanString(body.venue, 'Venue', { min: 1, max: 200 }),
    startsAt: cleanFutureDate(body.startsAt, 'Start time'),
    pricePaise: cleanInteger(body.pricePaise, 'Price in paise', { min: 0, max: 10000000 }),
    // 26 rows so each row can be a letter, A to Z.
    rows: cleanInteger(body.rows, 'Rows', { min: 1, max: 26 }),
    seatsPerRow: cleanInteger(body.seatsPerRow, 'Seats per row', { min: 1, max: 50 }),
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

module.exports = {
  validateVolunteer,
  validateCheckIn,
  validateRegister,
  validateRazorpayVerify,
  validateCheckout,
  validatePayment,
  validateLogin,
  validateEvent,
  cleanString,
  cleanEmail,
  cleanNewPassword,
};
