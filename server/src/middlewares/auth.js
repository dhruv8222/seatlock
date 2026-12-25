const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { jwtSecret } = require('../config/env');
const { AppError } = require('./errorHandler');

// Returns the logged-in user, or null.
async function findUserFromCookie(req) {
  let payload;
  try {
    payload = jwt.verify(req.cookies.token, jwtSecret);
  } catch {
    // Missing, expired or tampered token.
    return null;
  }
  // The token holds only the user id. Loading the user here means
  // role changes and deleted accounts take effect immediately.
  return User.findById(payload.userId);
}

// 401: we don't know who you are.
async function requireAuth(req, res, next) {
  req.user = await findUserFromCookie(req);
  if (!req.user) throw new AppError(401, 'Please log in');
  next();
}

// For public pages that show a bit more when you are logged in.
async function optionalAuth(req, res, next) {
  req.user = await findUserFromCookie(req);
  next();
}

// 403: we know who you are, but you're not allowed. Use after requireAuth.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new AppError(403, 'You do not have permission to do this');
    }
    next();
  };
}

module.exports = { findUserFromCookie, requireAuth, optionalAuth, requireRole };
