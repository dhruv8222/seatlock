// Runs before each test file. Uses a temporary MongoDB, never Atlas.
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';
// Tests never depend on your .env: payments are simulated unless a test file
// switches them (razorpay.test.js does, with dummy keys and no network).
process.env.PAYMENT_PROVIDER = 'simulated';

const os = require('os');
const mongoose = require('mongoose');
require('../src/app'); // loads every model

beforeAll(async () => {
  await mongoose.connect(process.env.TEST_MONGO_URI, {
    // Test files run in parallel, so each Jest worker gets its own database.
    dbName: `test-${process.env.JEST_WORKER_ID}`,
    // The MongoDB driver loads "os" with import(), which Jest blocks, so we pass it in.
    runtimeAdapters: { os },
  });
  // Wait for the indexes to be built.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

afterEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

afterAll(() => mongoose.disconnect());
