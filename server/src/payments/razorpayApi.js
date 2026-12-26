const env = require('../config/env');

// The three Razorpay API calls we need, with plain fetch (no SDK).
// Tests replace this whole file with jest.mock, so they never call Razorpay.
const BASE_URL = 'https://api.razorpay.com/v1';

async function call(method, path, body, extraHeaders = {}) {
  const { keyId, keySecret } = env.razorpay;
  const res = await fetch(BASE_URL + path, {
    method,
    headers: {
      // HTTP Basic auth: "key_id:key_secret" in base64.
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => null);
  // One request, no automatic retry. The status goes with the error, so a
  // caller can tell "Razorpay is busy" (429) from other failures.
  if (!res.ok) {
    const error = new Error(`Razorpay ${method} ${path} failed (${res.status}): ${data?.error?.description ?? 'no details'}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

// Amount in paise. The order fixes the amount, so Checkout can't change it.
function createOrder({ amountPaise, bookingId }) {
  return call('POST', '/orders', { amount: amountPaise, currency: 'INR', notes: { bookingId } });
}

// The real status, amount and currency of a payment, straight from Razorpay.
function fetchPayment(paymentId) {
  return call('GET', `/payments/${encodeURIComponent(paymentId)}`);
}

// Full refund. The idempotency key means a retry never refunds twice.
function refundPayment(paymentId) {
  return call('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, { speed: 'normal' }, {
    'X-Refund-Idempotency': `refund_${paymentId}`,
  });
}

module.exports = { createOrder, fetchPayment, refundPayment };
