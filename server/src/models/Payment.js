const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    // One payment (one order) per booking. A Razorpay order can have several
    // attempts, so a failed attempt keeps the same order.
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    provider: { type: String, enum: ['simulated', 'razorpay'], required: true },
    // Simulated: set at checkout. Razorpay: set when the user first clicks Pay.
    orderId: String,
    paymentId: String, // set when money arrives
    // created <-> failed
    // created | failed -> paid                  (never changes after this)
    // created | failed -> refund_due -> refunded (money arrived but nothing was booked)
    status: {
      type: String,
      enum: ['created', 'failed', 'paid', 'refund_due', 'refunded'],
      default: 'created',
    },
    refundId: String,
    refundAttemptedAt: Date,
  },
  { timestamps: true }
);

// Unique only where they are set, so many payments without them are fine.
paymentSchema.index(
  { orderId: 1 },
  { unique: true, partialFilterExpression: { orderId: { $type: 'string' } } }
);
paymentSchema.index(
  { paymentId: 1 },
  { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } }
);
// For the refund retry job.
paymentSchema.index({ status: 1, refundAttemptedAt: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
