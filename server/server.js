const http = require('http');
const app = require('./src/app');
const connectDB = require('./src/db/db');
const { port } = require('./src/config/env');
const mongoose = require('mongoose');
const { releaseExpiredHolds } = require('./src/services/seatService');
const { initSocket } = require('./src/realtime/socket');
const { retryRefunds } = require('./src/services/refundService');

// Other viewers see an expired hold become available when this runs.
const CLEANUP_INTERVAL_MS = 15 * 1000;

async function start() {
  await connectDB();
  // Make the database's indexes match the schemas before taking requests:
  // create new ones and drop old ones (stage 5 replaced the orderId index).
  // The unique ones matter.
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

  setInterval(() => {
    releaseExpiredHolds().catch((err) => console.error('Hold cleanup failed:', err.message));
    retryRefunds().catch((err) => console.error('Refund retry failed:', err.message));
  }, CLEANUP_INTERVAL_MS);

  // Express and Socket.IO share one HTTP server, so they share one port.
  const server = http.createServer(app);
  initSocket(server);
  server.on('error', (err) => {
    console.error('Could not start the server:', err.message); // e.g. port in use
    process.exit(1);
  });
  server.listen(port, () => console.log(`Server running on port ${port}`));
}

start().catch((err) => {
  console.error('Could not start the server:', err.message);
  process.exit(1);
});
