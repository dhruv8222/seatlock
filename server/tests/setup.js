// Runs before each test file. Uses a temporary MongoDB, never Atlas.
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

const os = require('os');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../src/models/User');

let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  // The MongoDB driver loads "os" with import(), which Jest blocks, so we pass it in.
  await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os } });
  await User.init(); // wait for the unique email index to be built
});

afterEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});
