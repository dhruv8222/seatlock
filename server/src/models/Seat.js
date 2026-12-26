const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const seatSchema = new mongoose.Schema(
  {
    event: { type: ObjectId, ref: 'Event', required: true },
    label: { type: String, required: true }, // "A1"
    row: { type: String, required: true }, // "A"
    number: { type: Number, required: true }, // 1
    status: { type: String, enum: ['available', 'held', 'booked'], default: 'available' },
    heldBy: { type: ObjectId, ref: 'User' },
    holdExpiresAt: Date,
    booking: { type: ObjectId, ref: 'Booking' }, // used from stage 3
    // Who booked it. Only for counting a user's seats against the event's
    // limit; never sent to clients.
    bookedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// An event can never have two seats with the same label.
seatSchema.index({ event: 1, label: 1 }, { unique: true });
// Lets the cleanup job find expired holds quickly. Not a TTL index:
// that would delete the whole seat, not just the hold.
seatSchema.index({ status: 1, holdExpiresAt: 1 });

module.exports = mongoose.model('Seat', seatSchema);
