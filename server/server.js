const app = require('./src/app');
const connectDB = require('./src/db/db');
const { port } = require('./src/config/env');
const mongoose = require('mongoose');
const { releaseExpiredHolds } = require('./src/services/seatService');

const CLEANUP_INTERVAL_MS = 60 * 1000;

async function start() {
  await connectDB();
  // Build every model's indexes before taking requests. The unique ones matter.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  setInterval(() => {
    releaseExpiredHolds().catch((err) => console.error('Hold cleanup failed:', err.message));
  }, CLEANUP_INTERVAL_MS);

  app.listen(port, (err) => {
    if (err) throw err;
    console.log(`Server running on port ${port}`);
  });
}

start().catch((err) => {
  console.error('Could not start the server:', err.message);
  process.exit(1);
});
