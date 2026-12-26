const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { jwtSecret, isProduction } = require('../config/env');
const { AppError } = require('../middlewares/errorHandler');
const { registerUser, toPublicUser } = require('../services/authService');

const SEVEN_DAYS_IN_SECONDS = 7 * 24 * 60 * 60;

const cookieOptions = {
  httpOnly: true, // JavaScript in the browser can't read it (limits XSS damage)
  sameSite: 'lax', // not sent on cross-site POST/PUT/DELETE (blocks CSRF)
  secure: isProduction, // HTTPS only in production
};

async function register(req, res) {
  const user = await registerUser(req.body);
  res.status(201).json({ user: await toPublicUser(user) });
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
  res.json({ user: await toPublicUser(user) });
}

function logout(req, res) {
  res.clearCookie('token', cookieOptions);
  res.status(204).end();
}

async function getCurrentUser(req, res) {
  res.json({ user: await toPublicUser(req.user) });
}

module.exports = { register, login, logout, getCurrentUser };
