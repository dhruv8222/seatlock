// Runs once before all test files. Transactions need a replica set,
// so we start a temporary one with a single member.
const { MongoMemoryReplSet } = require('mongodb-memory-server');

module.exports = async () => {
  globalThis.mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.TEST_MONGO_URI = globalThis.mongo.getUri();
};
