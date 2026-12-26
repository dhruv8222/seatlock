const { rateLimit } = require('express-rate-limit');

// Check-in: 60 requests a minute per logged-in user. A volunteer scanning a
// queue needs 10-20. Keyed by user id, not IP, because many volunteers can
// share one college Wi-Fi. Use after requireAuth.
// The counts live in this server's memory, which is fine for one server.
const checkInLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many check-ins. Wait a minute and try again.', reason: 'rate_limited' },
});

module.exports = { checkInLimiter };
