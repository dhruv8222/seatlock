const crypto = require('crypto');
const Payment = require('../models/Payment');
const razorpayApi = require('../payments/razorpayApi');

const RETRY_AFTER_MS = 60 * 1000;

// Money arrived but nothing was booked (late, wrong amount, or the booking
// was cancelled). Records the payment and marks it for refund.
// The filter means only one caller can mark it, so only one starts a refund
// even if the client and the webhook both arrive.
async function markForRefund(paymentDocId, paymentId) {
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentDocId, status: { $in: ['created', 'failed'] } },
    { $set: { status: 'refund_due', paymentId, refundAttemptedAt: new Date() } },
    { returnDocument: 'after' }
  );
  // Not awaited: a slow Razorpay call must not delay the response.
  if (payment) refund(payment).catch((err) => console.error('Refund failed, will retry:', err.message));
  return Boolean(payment);
}

async function refund(payment) {
  await Payment.updateOne({ _id: payment._id }, { refundAttemptedAt: new Date() });
  const refundId =
    payment.provider === 'razorpay'
      ? (await razorpayApi.refundPayment(payment.paymentId)).id
      : `sim_refund_${crypto.randomUUID()}`;
  await Payment.updateOne({ _id: payment._id, status: 'refund_due' }, { status: 'refunded', refundId });
}

// Runs on the timer in server.js. Razorpay can only refund a captured
// payment, and the network can fail, so refunds that failed are tried again.
async function retryRefunds() {
  const due = await Payment.find({
    status: 'refund_due',
    refundAttemptedAt: { $lte: new Date(Date.now() - RETRY_AFTER_MS) },
  });
  for (const payment of due) {
    await refund(payment).catch((err) => console.error('Refund retry failed:', err.message));
  }
}

module.exports = { markForRefund, retryRefunds };
