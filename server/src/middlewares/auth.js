const jwt = require('jsonwebtoken');
const User = require('../models/User');
const University = require('../models/University');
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

// Which university is asking. A logged-in user's university comes from
// the database, never from the request, so they can't switch. A visitor
// sends the one they chose (its shortCode), e.g. X-University: BU.
async function viewerFor(user, chosenShortCode) {
  if (user) return { user, universityId: user.university };
  let universityId = null;
  if (typeof chosenShortCode === 'string' && /^[A-Za-z0-9]{2,10}$/.test(chosenShortCode)) {
    const university = await University.findOne({ shortCode: chosenShortCode.toUpperCase() }).select('_id');
    universityId = university?._id ?? null;
  }
  return { user: null, universityId };
}

// 401: we don't know who you are.
async function requireAuth(req, res, next) {
  req.user = await findUserFromCookie(req);
  if (!req.user) throw new AppError(401, 'Please log in');
  req.viewer = await viewerFor(req.user);
  next();
}

// For public pages that show a bit more when you are logged in.
async function optionalAuth(req, res, next) {
  req.user = await findUserFromCookie(req);
  req.viewer = await viewerFor(req.user, req.get('X-University'));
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

module.exports = { findUserFromCookie, viewerFor, requireAuth, optionalAuth, requireRole };
