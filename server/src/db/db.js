const mongoose = require('mongoose');
const { mongoUri } = require('../config/env');

async function connectDB() {
  if (!mongoUri) {
    throw new Error('MONGODB_URI is missing. Copy .env.example to .env and fill it in.');
  }
  await mongoose.connect(mongoUri);
  console.log('MongoDB connected');
}

module.exports = connectDB;
