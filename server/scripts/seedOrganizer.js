// Creates one organizer from the SEED_ORGANIZER_* values in .env.
// Run with: npm run seed
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../src/db/db');
const User = require('../src/models/User');
const { cleanString, cleanEmail, cleanNewPassword } = require('../src/middlewares/validate');

async function seed() {
  const name = cleanString(process.env.SEED_ORGANIZER_NAME, 'SEED_ORGANIZER_NAME', { min: 1, max: 80 });
  const email = cleanEmail(process.env.SEED_ORGANIZER_EMAIL);
  const password = cleanNewPassword(process.env.SEED_ORGANIZER_PASSWORD);

  await connectDB();

  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`Nothing changed: that email already exists with role "${existing.role}".`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await User.create({ name, email, passwordHash, role: 'organizer' });
  console.log('Organizer created.');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
