// Creates seats for events that were made before stage 2.
// Run with: npm run backfill:seats
const mongoose = require('mongoose');
const connectDB = require('../src/db/db');
const Seat = require('../src/models/Seat');
const { createMissingSeats } = require('../src/services/seatService');

async function backfill() {
  await connectDB();
  await Seat.init(); // build the indexes first
  const fixed = await createMissingSeats();
  console.log(`Created seats for ${fixed} event(s).`);
}

backfill()
  .catch((err) => {
    console.error('Backfill failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
