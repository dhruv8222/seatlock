const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

// "This user may check in tickets for this event."
// A separate collection, not an array on Event, because events are public
// and this list should not be.
const volunteerSchema = new mongoose.Schema(
  {
    event: { type: ObjectId, ref: 'Event', required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    addedBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

volunteerSchema.index({ event: 1, user: 1 }, { unique: true }); // no duplicates
volunteerSchema.index({ user: 1 }); // "which events can I check in for?"

module.exports = mongoose.model('Volunteer', volunteerSchema);
