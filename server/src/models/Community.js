const mongoose = require('mongoose');

const COMMUNITY_TYPES = ['club', 'society', 'department', 'student_council', 'other'];

// How a name is shown: trimmed, with runs of spaces made into one.
function cleanName(name) {
  return String(name).trim().replace(/\s+/g, ' ');
}

// How a name is compared: "ACM" and " acm " give the same key, "acm".
// Spaces inside are kept (one each), so "A C M" is a different name.
function nameKeyOf(name) {
  return cleanName(name).toLowerCase();
}

// Who organizes an event: a club, society, department, and so on.
const communitySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    // Lower-case copy of the name. The unique index below is on this,
    // so two communities can't differ only in case or spaces.
    nameKey: { type: String, required: true },
    type: { type: String, enum: COMMUNITY_TYPES, required: true },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// Runs on create() and save(). Upserts (updateOne) skip this hook, so they
// must set nameKey themselves (see migrationService).
communitySchema.pre('validate', function () {
  if (this.name) {
    this.name = cleanName(this.name);
    this.nameKey = nameKeyOf(this.name);
  }
});

// The real guard against duplicates: it also holds when two people
// create "ACM" at the same moment.
communitySchema.index({ university: 1, nameKey: 1 }, { unique: true });

module.exports = mongoose.model('Community', communitySchema);
module.exports.COMMUNITY_TYPES = COMMUNITY_TYPES;
module.exports.cleanName = cleanName;
module.exports.nameKeyOf = nameKeyOf;
