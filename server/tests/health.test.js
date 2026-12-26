const os = require('os');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');

test('health is 200 while connected to MongoDB, and needs no login', async () => {
  const res = await request(app).get('/api/health').expect(200);
  expect(res.body).toEqual({ ok: true, db: 'up' });
});

test('health is 503 while the database is disconnected', async () => {
  await mongoose.disconnect();
  try {
    const res = await request(app).get('/api/health').expect(503);
    expect(res.body).toEqual({ ok: false, db: 'down' });
  } finally {
    // Reconnect the same way setup.js does, so its cleanup still works.
    await mongoose.connect(process.env.TEST_MONGO_URI, {
      dbName: `test-${process.env.JEST_WORKER_ID}`,
      runtimeAdapters: { os },
    });
  }
  await request(app).get('/api/health').expect(200);
});
