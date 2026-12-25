const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

// Fail at startup instead of at the first login.
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is missing. Copy .env.example to .env and fill it in.');
}

// "simulated" (default: tests, CI, no keys needed) or "razorpay".
const paymentProvider = process.env.PAYMENT_PROVIDER || 'simulated';
if (!['simulated', 'razorpay'].includes(paymentProvider)) {
  throw new Error('PAYMENT_PROVIDER must be "simulated" or "razorpay".');
}
if (paymentProvider === 'razorpay') {
  for (const name of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) {
    if (!process.env[name]) throw new Error(`${name} is missing. Add it to .env.`);
  }
}

// Services read env.paymentProvider and env.razorpay when they run (not when
// they load), so a test can switch them with jest.replaceProperty.
module.exports = {
  port: process.env.PORT || 4000,
  isProduction: process.env.NODE_ENV === 'production',
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  paymentProvider,
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
  },
};
