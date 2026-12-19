const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { jwtSecret } = require('../config/env');
const { AppError } = require('./errorHandler');

// 401: we don't know who you are.
async function requireAuth(req, res, next) {
  let payload;
  try {
    payload = jwt.verify(req.cookies.token, jwtSecret);
  } catch {
    // Missing, expired or tampered token.
    throw new AppError(401, 'Please log in');
  }

  // The token holds only the user id. Loading the user here means
  // role changes and deleted accounts take effect immediately.
  const user = await User.findById(payload.userId);
  if (!user) throw new AppError(401, 'Please log in');

  req.user = user;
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

module.exports = { requireAuth, requireRole };
