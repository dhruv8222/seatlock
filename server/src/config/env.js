const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

// Fail at startup instead of at the first login.
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is missing. Copy .env.example to .env and fill it in.');
}

module.exports = {
  port: process.env.PORT || 4000,
  isProduction: process.env.NODE_ENV === 'production',
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
};
