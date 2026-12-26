const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const ROLE_TYPES = ['student', 'faculty', 'staff'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select: false keeps the hash out of every query unless we ask for it.
    passwordHash: { type: String, required: true, select: false },
    // What they may DO: book, organize, check in.
    role: { type: String, enum: ['user', 'organizer', 'volunteer'], default: 'user' },

    // Stage 7A. Who they ARE. Required at signup (validate.js), but not
    // here, so accounts from before 7A still load and save.
    university: { type: ObjectId, ref: 'University', required: true },
    roleType: { type: String, enum: ROLE_TYPES },
    school: { type: String, uppercase: true, trim: true }, // a code from university.schools
    year: { type: Number, min: 1, max: 6 }, // students only
    // Organizers create events only for these.
    communities: [{ type: ObjectId, ref: 'Community' }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
module.exports.ROLE_TYPES = ROLE_TYPES;
