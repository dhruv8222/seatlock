const mongoose = require('mongoose');

const universitySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // Short and unique, e.g. "BU". Logged-out visitors send it as X-University.
    shortCode: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9]{2,10}$/ },
    // If set, signups must use an email at this domain. Not enforced when empty.
    emailDomain: { type: String, lowercase: true, trim: true },
    logoUrl: { type: String, trim: true },
    // What students pick at signup and organizers restrict events to.
    // Users and events store the code.
    schools: [
      {
        _id: false,
        code: { type: String, required: true, uppercase: true, trim: true },
        name: { type: String, required: true, trim: true },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('University', universitySchema);
