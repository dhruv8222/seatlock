const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { jwtSecret, isProduction } = require('../config/env');
const { AppError } = require('../middlewares/errorHandler');

const SEVEN_DAYS_IN_SECONDS = 7 * 24 * 60 * 60;

const cookieOptions = {
  httpOnly: true, // JavaScript in the browser can't read it (limits XSS damage)
  sameSite: 'lax', // not sent on cross-site POST/PUT/DELETE (blocks CSRF)
  secure: isProduction, // HTTPS only in production
};

// Choose exactly which fields the client sees.
function publicUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role };
}

async function register(req, res) {
  const { name, email, password } = req.body;
  const passwordHash = await bcrypt.hash(password, 10);

  // Role is hardcoded. A duplicate email is rejected by the unique index,
  // which stays correct even if two requests arrive at the same moment.
  const user = await User.create({ name, email, passwordHash, role: 'user' });
  res.status(201).json({ user: publicUser(user) });
}

async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');

  // Same message for both cases, so it doesn't reveal which emails exist.
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError(401, 'Incorrect email or password');
  }

  const token = jwt.sign({ userId: user._id }, jwtSecret, { expiresIn: SEVEN_DAYS_IN_SECONDS });
  res.cookie('token', token, { ...cookieOptions, maxAge: SEVEN_DAYS_IN_SECONDS * 1000 });
  res.json({ user: publicUser(user) });
}

function logout(req, res) {
  res.clearCookie('token', cookieOptions);
  res.status(204).end();
}

function getCurrentUser(req, res) {
  res.json({ user: publicUser(req.user) });
}

module.exports = { register, login, logout, getCurrentUser };
