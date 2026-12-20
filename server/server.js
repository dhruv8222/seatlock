const app = require('./src/app');
const connectDB = require('./src/db/db');
const { port } = require('./src/config/env');
const Seat = require('./src/models/Seat');
const { releaseExpiredHolds } = require('./src/services/seatService');

const CLEANUP_INTERVAL_MS = 60 * 1000;

async function start() {
  await connectDB();
  await Seat.init(); // make sure the seat indexes exist before taking requests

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
