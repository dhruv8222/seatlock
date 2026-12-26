const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const WebhookEvent = require('../models/WebhookEvent');
const env = require('../config/env');
const razorpayApi = require('../payments/razorpayApi');
const { verifyCheckoutSignature, verifyWebhookSignature } = require('../payments/signatures');
const { confirmPayment, INACTIVE_MESSAGES, FREE_MESSAGE } = require('./bookingService');
const { AppError } = require('../middlewares/errorHandler');

// What the checkout page needs to know. The key id is public by design.
function getConfig() {
  const provider = env.paymentProvider;
  return { provider, keyId: provider === 'razorpay' ? env.razorpay.keyId : null };
}

// My booking and its Razorpay payment. Other people's bookings are "not found".
async function findMyRazorpayPayment(bookingId, userId) {
  const booking = await Booking.findOne({ _id: bookingId, user: userId });
  if (!booking) throw new AppError(404, 'Booking not found');
  // Free: no Payment, and Razorpay never sees it (it refuses 0-amount orders).
  if (booking.amountPaise === 0) throw new AppError(409, FREE_MESSAGE);
  const payment = await Payment.findOne({ booking: booking._id });
  if (payment.provider !== 'razorpay') throw new AppError(409, 'This booking does not use Razorpay');
  return { booking, payment };
}

// ---- Step 1: create the order (or reuse it) ----

// Razorpay replied 429 (too many requests). We don't retry by ourselves:
// retrying straight away only adds to the load. The user can click Pay again.
const RAZORPAY_BUSY = 'Payment is busy, please try again in a minute.';

async function createRazorpayOrder(bookingId, userId) {
  const { booking, payment } = await findMyRazorpayPayment(bookingId, userId);
  if (booking.status === 'confirmed') throw new AppError(409, 'This booking is already paid');
  if (booking.status !== 'pending' || booking.expiresAt <= new Date()) {
    throw new AppError(409, INACTIVE_MESSAGES.expired);
  }

  // One order per booking: a second click, or a retry after a failed
  // attempt, reuses it.
  if (!payment.orderId) {
    let order;
    try {
      // The amount comes from the database, never from the client.
      order = await razorpayApi.createOrder({ amountPaise: payment.amountPaise, bookingId: String(booking._id) });
    } catch (err) {
      console.error(err.message);
      // 503: the problem is upstream and temporary, not in the user's request.
      if (err.status === 429) throw new AppError(503, RAZORPAY_BUSY);
      throw new AppError(502, 'We could not start the payment. Please try again.');
    }
    // Saved only if no order is saved yet. If two clicks raced, the first
    // one saved wins and the other order is simply never paid.
    await Payment.updateOne({ _id: payment._id, orderId: { $exists: false } }, { orderId: order.id });
  }

  const saved = await Payment.findById(payment._id);
  return {
    keyId: env.razorpay.keyId,
    orderId: saved.orderId,
    amountPaise: saved.amountPaise,
    currency: saved.currency,
  };
}

// ---- Step 2a: the browser says it paid ----

async function verifyCheckoutPayment(bookingId, userId, { orderId, paymentId, signature }) {
  const { payment } = await findMyRazorpayPayment(bookingId, userId);

  // The signature proves Razorpay made this payment for OUR order.
  if (!payment.orderId || orderId !== payment.orderId) {
    throw new AppError(400, 'These payment details are not for this booking');
  }
  if (!verifyCheckoutSignature(payment.orderId, paymentId, signature)) {
    throw new AppError(400, 'Payment signature is not valid');
  }

  // Ask Razorpay for the real amount and status rather than trusting the browser.
  let found;
  try {
    found = await razorpayApi.fetchPayment(paymentId);
  } catch (err) {
    console.error(err.message);
    throw new AppError(502, 'We could not check your payment. If money was taken, it will be confirmed shortly.');
  }
  if (found.order_id !== payment.orderId) throw new AppError(400, 'These payment details are not for this booking');
  if (found.status !== 'authorized' && found.status !== 'captured') {
    throw new AppError(409, 'This payment has not gone through. You can try again.');
  }

  return confirmPayment(payment.orderId, found.id, { amountPaise: found.amount, currency: found.currency });
}

// ---- Step 2b: Razorpay's webhook ----

// Returns a short result for the log. Throws 400 for a bad signature.
async function handleWebhook(rawBody, signature, eventId) {
  if (!Buffer.isBuffer(rawBody) || !verifyWebhookSignature(rawBody, signature)) {
    throw new AppError(400, 'Invalid signature');
  }
  const body = JSON.parse(rawBody); // safe: the signature proved Razorpay sent it

  // Razorpay sends each event at least once. A repeat has the same id, so
  // this insert fails on the unique index and we stop here.
  if (eventId) {
    try {
      await WebhookEvent.create({ eventId, type: body.event });
    } catch (err) {
      if (err.code === 11000) return 'duplicate';
      throw err;
    }
  }

  try {
    await processEvent(body);
    return 'processed';
  } catch (err) {
    // A 4xx is a final answer (unknown order, late payment, already paid):
    // reply 200 so Razorpay doesn't keep resending it.
    if (err.status && err.status < 500) return `ignored: ${err.message}`;
    // Anything else (e.g. the database is down): forget the event so
    // Razorpay's retry is handled, and reply 500.
    if (eventId) await WebhookEvent.deleteOne({ eventId });
    throw err;
  }
}

async function processEvent(body) {
  const entity = body.payload?.payment?.entity;
  if (!entity?.order_id) return;

  if (body.event === 'payment.captured' || body.event === 'order.paid') {
    await confirmPayment(entity.order_id, entity.id, { amountPaise: entity.amount, currency: entity.currency });
  } else if (body.event === 'payment.failed') {
    // Only created -> failed. A paid or refunded payment never goes back.
    await Payment.updateOne({ orderId: entity.order_id, status: 'created' }, { status: 'failed' });
  }
}

module.exports = { getConfig, createRazorpayOrder, verifyCheckoutPayment, handleWebhook };
