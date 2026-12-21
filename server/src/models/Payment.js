const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    // One payment (one order) per booking. In stage 5 a Razorpay order can
    // have several attempts, so this stays one-to-one.
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    amountPaise: { type: Number, required: true, min: 0 },
    provider: { type: String, enum: ['simulated', 'razorpay'], required: true },
    orderId: { type: String, required: true, unique: true },
    paymentId: String, // set when paid
    // created or failed -> paid. Never back from paid.
    status: { type: String, enum: ['created', 'failed', 'paid'], default: 'created' },
  },
  { timestamps: true }
);

// Unique only where it is set, so many unpaid payments are fine.
paymentSchema.index(
  { paymentId: 1 },
  { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } }
);

module.exports = mongoose.model('Payment', paymentSchema);
