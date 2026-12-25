const crypto = require('crypto');
const env = require('../config/env');

const HEX_SHA256 = /^[a-f0-9]{64}$/; // an HMAC-SHA256 written as hex

function hmacHex(secret, data) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

// timingSafeEqual takes the same time however many characters match, so an
// attacker can't guess a signature one character at a time. It throws if the
// lengths differ, so the format is checked first.
function sameSignature(expected, received) {
  if (typeof received !== 'string' || !HEX_SHA256.test(received)) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
}

// Sent by Razorpay Checkout to the browser after a successful payment.
// orderId must be OUR saved order id, not one the client chose.
function verifyCheckoutSignature(orderId, paymentId, signature) {
  const expected = hmacHex(env.razorpay.keySecret, `${orderId}|${paymentId}`);
  return sameSignature(expected, signature);
}

// X-Razorpay-Signature on a webhook: an HMAC of the exact bytes sent.
// Parsing and re-encoding the JSON could change them, so we use the raw body.
function verifyWebhookSignature(rawBody, signature) {
  const expected = hmacHex(env.razorpay.webhookSecret, rawBody);
  return sameSignature(expected, signature);
}

module.exports = { hmacHex, verifyCheckoutSignature, verifyWebhookSignature };
