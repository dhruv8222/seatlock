const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const bookingSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    event: { type: ObjectId, ref: 'Event', required: true },
    seats: [{ type: ObjectId, ref: 'Seat', required: true }],
    // Copied at checkout, like the amount, so later changes don't affect it.
    seatLabels: [{ type: String, required: true }],
    amountPaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'expired', 'cancelled'],
      default: 'pending',
    },
    // When the earliest hold ends. Only used for the countdown: payment
    // re-checks the real holds on the seats.
    expiresAt: { type: Date, required: true },
    confirmedAt: Date,
  },
  { timestamps: true }
);

// At most one pending booking per user per event. This is what stops two
// checkouts at the same moment from creating duplicates.
bookingSchema.index(
  { user: 1, event: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
bookingSchema.index({ user: 1, createdAt: -1 }); // My Bookings
bookingSchema.index({ status: 1, expiresAt: 1 }); // cleanup job

module.exports = mongoose.model('Booking', bookingSchema);
