const app = require('./src/app');
const connectDB = require('./src/db/db');
const { port } = require('./src/config/env');

async function start() {
  await connectDB();
  app.listen(port, (err) => {
    if (err) throw err;
    console.log(`Server running on port ${port}`);
  });
}

start().catch((err) => {
  console.error('Could not start the server:', err.message);
  process.exit(1);
});
