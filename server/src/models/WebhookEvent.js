const mongoose = require('mongoose');

// One document per Razorpay webhook event we have handled. Razorpay may send
// the same event more than once (same x-razorpay-event-id); the unique index
// makes the second insert fail, so we know to ignore it.
const webhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: String, // e.g. "payment.captured"
  },
  { timestamps: true }
);

module.exports = mongoose.model('WebhookEvent', webhookEventSchema);
