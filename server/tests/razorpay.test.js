const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/env');
const Booking = require('../src/models/Booking');
const Payment = require('../src/models/Payment');
const Seat = require('../src/models/Seat');
const WebhookEvent = require('../src/models/WebhookEvent');
const razorpayApi = require('../src/payments/razorpayApi');
const { retryRefunds } = require('../src/services/refundService');
const bookingService = require('../src/services/bookingService');
const { loginAs, eventData, holdSeats } = require('./helpers');

// Never call Razorpay. setup.js has already loaded the app, so instead of
// jest.mock we replace the functions on the module object the services use.
for (const name of ['createOrder', 'fetchPayment', 'refundPayment']) jest.spyOn(razorpayApi, name);

// Dummy secrets, only for this file. Test payloads are signed with them.
const KEY_SECRET = 'test_key_secret';
const WEBHOOK_SECRET = 'test_webhook_secret';
jest.replaceProperty(env, 'paymentProvider', 'razorpay');
jest.replaceProperty(env, 'razorpay', {
  keyId: 'rzp_test_dummy',
  keySecret: KEY_SECRET,
  webhookSecret: WEBHOOK_SECRET,
});

const PRICE = 19900;
let me;
let eventId;
let seats;
let razorpayPayments; // what the fake fetchPayment returns, by payment id
let counter = 0;

beforeEach(async () => {
  jest.clearAllMocks();
  // A safety net: any real network call fails the test.
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Tests must not use the network'));
  razorpayPayments = {};
  razorpayApi.createOrder.mockImplementation(async ({ amountPaise }) => ({
    id: `order_test${++counter}`,
    amount: amountPaise,
    currency: 'INR',
    status: 'created',
  }));
  razorpayApi.fetchPayment.mockImplementation(async (id) => {
    if (!razorpayPayments[id]) throw new Error('not found');
    return razorpayPayments[id];
  });
  razorpayApi.refundPayment.mockImplementation(async (id) => ({ id: `rfnd_${id}`, status: 'processed' }));

  const organizer = await loginAs('organizer');
  me = await loginAs('user', 'me@test.com');
  const res = await organizer.agent
    .post('/api/events')
    .send(eventData({ pricePaise: PRICE, rows: 1, seatsPerRow: 10 }))
    .expect(201);
  eventId = res.body.event._id;
  seats = await Seat.find({ event: eventId }).sort({ number: 1 });
});

// ---- Helpers ----

const sign = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

// Holds the seats, checks out and creates the Razorpay order.
async function bookingWithOrder(list) {
  await holdSeats(me.agent, eventId, list);
  const checkout = await me.agent
    .post('/api/bookings/checkout')
    .send({ eventId, seatIds: list.map((seat) => String(seat._id)) })
    .expect(201);
  const bookingId = checkout.body.booking.id;
  const order = await me.agent.post(`/api/bookings/${bookingId}/razorpay-order`).expect(200);
  return { bookingId, orderId: order.body.orderId, amountPaise: order.body.amountPaise };
}

// A payment as Razorpay would describe it. Also what fetchPayment returns.
function razorpayPayment(orderId, amount, overrides = {}) {
  const payment = {
    id: `pay_test${++counter}`,
    entity: 'payment',
    order_id: orderId,
    amount,
    currency: 'INR',
    status: 'captured',
    ...overrides,
  };
  razorpayPayments[payment.id] = payment;
  return payment;
}

// What the browser sends after Checkout succeeds.
function verify(bookingId, orderId, paymentId, signature = sign(KEY_SECRET, `${orderId}|${paymentId}`)) {
  return me.agent.post(`/api/bookings/${bookingId}/razorpay-verify`).send({
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
  });
}

// A webhook, sent as the exact JSON text that was signed.
function webhook(event, payment, { eventId: id = `evt_${++counter}`, signature, raw } = {}) {
  const body =
    raw ??
    JSON.stringify({
      entity: 'event',
      event,
      contains: ['payment'],
      payload: { payment: { entity: payment } },
      created_at: Math.floor(Date.now() / 1000),
    });
  return request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Event-Id', id)
    .set('X-Razorpay-Signature', signature ?? sign(WEBHOOK_SECRET, body))
    .send(body);
}

async function waitForPayment(bookingId, status) {
  for (let i = 0; i < 50; i++) {
    const payment = await Payment.findOne({ booking: bookingId });
    if (payment.status === status) return payment;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Payment never became ${status}`);
}

async function expectNothingBooked(bookingId, list) {
  for (const seat of list) {
    expect((await Seat.findById(seat._id)).status).not.toBe('booked');
  }
  expect((await Booking.findById(bookingId)).status).not.toBe('confirmed');
}

// ---- Creating the order ----

describe('creating the Razorpay order', () => {
  test("uses the booking's saved amount in paise and INR, and is reused", async () => {
    const { bookingId, orderId, amountPaise } = await bookingWithOrder(seats.slice(0, 2));

    expect(amountPaise).toBe(2 * PRICE);
    expect(razorpayApi.createOrder).toHaveBeenCalledTimes(1);
    expect(razorpayApi.createOrder).toHaveBeenCalledWith({ amountPaise: 2 * PRICE, bookingId });
    expect((await Payment.findOne({ booking: bookingId })).orderId).toBe(orderId);

    // A second click (or a retry after a failed attempt) gets the same order.
    const again = await me.agent.post(`/api/bookings/${bookingId}/razorpay-order`).expect(200);
    expect(again.body).toEqual({ keyId: 'rzp_test_dummy', orderId, amountPaise: 2 * PRICE, currency: 'INR' });
    expect(razorpayApi.createOrder).toHaveBeenCalledTimes(1);
  });

  test('two clicks at once end up with one saved order', async () => {
    await holdSeats(me.agent, eventId, [seats[0]]);
    const checkout = await me.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: [String(seats[0]._id)] })
      .expect(201);
    const url = `/api/bookings/${checkout.body.booking.id}/razorpay-order`;

    const [a, b] = await Promise.all([me.agent.post(url), me.agent.post(url)]);
    expect(a.body.orderId).toBe(b.body.orderId);
  });

  test('a retry after a failed payment attempt reuses the same order', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    await webhook('payment.failed', razorpayPayment(orderId, PRICE, { status: 'failed' })).expect(200);

    const retry = await me.agent.post(`/api/bookings/${bookingId}/razorpay-order`).expect(200);

    expect(retry.body.orderId).toBe(orderId);
    expect(razorpayApi.createOrder).toHaveBeenCalledTimes(1);
  });

  test('a 429 from Razorpay gives a clear "busy" message, is not retried, and the next click works', async () => {
    await holdSeats(me.agent, eventId, [seats[0]]);
    const checkout = await me.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: [String(seats[0]._id)] })
      .expect(201);
    const bookingId = checkout.body.booking.id;
    const url = `/api/bookings/${bookingId}/razorpay-order`;
    const tooMany = Object.assign(new Error('Razorpay POST /orders failed (429): Too many requests'), { status: 429 });
    razorpayApi.createOrder.mockRejectedValueOnce(tooMany);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});

    const busy = await me.agent.post(url).expect(503);

    expect(busy.body.message).toBe('Payment is busy, please try again in a minute.');
    expect(razorpayApi.createOrder).toHaveBeenCalledTimes(1); // no automatic retry
    expect((await Payment.findOne({ booking: bookingId })).orderId).toBeUndefined();
    expect((await Booking.findById(bookingId)).status).toBe('pending'); // the seats stay held

    // The user clicks Pay again later: now an order is created and saved.
    const ok = await me.agent.post(url).expect(200);
    expect(razorpayApi.createOrder).toHaveBeenCalledTimes(2);
    expect((await Payment.findOne({ booking: bookingId })).orderId).toBe(ok.body.orderId);
    log.mockRestore();
  });

  test('other Razorpay failures keep the general message', async () => {
    await holdSeats(me.agent, eventId, [seats[0]]);
    const checkout = await me.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: [String(seats[0]._id)] })
      .expect(201);
    razorpayApi.createOrder.mockRejectedValueOnce(Object.assign(new Error('Razorpay POST /orders failed (500)'), { status: 500 }));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await me.agent.post(`/api/bookings/${checkout.body.booking.id}/razorpay-order`).expect(502);

    expect(res.body.message).toBe('We could not start the payment. Please try again.');
    log.mockRestore();
  });

  test('the simulated pay route is refused for a Razorpay booking', async () => {
    const { bookingId } = await bookingWithOrder([seats[0]]);
    await me.agent.post(`/api/bookings/${bookingId}/pay`).send({ outcome: 'success' }).expect(404);
    expect((await Booking.findById(bookingId)).status).toBe('pending');
  });
});

// ---- The browser's success callback ----

describe('client signature', () => {
  test('a valid signature confirms the booking', async () => {
    const { bookingId, orderId } = await bookingWithOrder(seats.slice(0, 2));
    const payment = razorpayPayment(orderId, 2 * PRICE);

    const res = await verify(bookingId, orderId, payment.id).expect(200);

    expect(res.body.booking.status).toBe('confirmed');
    expect(razorpayApi.fetchPayment).toHaveBeenCalledWith(payment.id);
    const saved = await Payment.findOne({ booking: bookingId });
    expect(saved.status).toBe('paid');
    expect(saved.paymentId).toBe(payment.id);
    for (const seat of seats.slice(0, 2)) expect((await Seat.findById(seat._id)).status).toBe('booked');
  });

  test('a tampered signature, or one for another order, is rejected', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    const payment = razorpayPayment(orderId, PRICE);
    const good = sign(KEY_SECRET, `${orderId}|${payment.id}`);
    const tampered = (good[0] === 'a' ? 'b' : 'a') + good.slice(1);

    await verify(bookingId, orderId, payment.id, tampered).expect(400);
    await verify(bookingId, orderId, payment.id, 'not-a-signature').expect(400);
    // Signed with the wrong secret.
    await verify(bookingId, orderId, payment.id, sign('wrong', `${orderId}|${payment.id}`)).expect(400);
    // A correctly signed payment for a different order.
    await verify(bookingId, 'order_other', payment.id, sign(KEY_SECRET, `order_other|${payment.id}`)).expect(400);

    expect(razorpayApi.fetchPayment).not.toHaveBeenCalled();
    expect((await Seat.findById(seats[0]._id)).status).toBe('held');
    expect((await Booking.findById(bookingId)).status).toBe('pending');
  });

  test("someone else can't verify my booking", async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    const payment = razorpayPayment(orderId, PRICE);
    const other = await loginAs('user', 'other@test.com');

    await other.agent
      .post(`/api/bookings/${bookingId}/razorpay-verify`)
      .send({
        razorpay_order_id: orderId,
        razorpay_payment_id: payment.id,
        razorpay_signature: sign(KEY_SECRET, `${orderId}|${payment.id}`),
      })
      .expect(404);
  });
});

// ---- Webhook ----

describe('webhook', () => {
  test('a valid payment.captured webhook confirms the booking', async () => {
    const { bookingId, orderId } = await bookingWithOrder(seats.slice(0, 2));
    const payment = razorpayPayment(orderId, 2 * PRICE);

    await webhook('payment.captured', payment).expect(200);

    expect((await Booking.findById(bookingId)).status).toBe('confirmed');
    expect((await Payment.findOne({ booking: bookingId })).paymentId).toBe(payment.id);
  });

  test('order.paid confirms the booking too', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    await webhook('order.paid', razorpayPayment(orderId, PRICE)).expect(200);
    expect((await Booking.findById(bookingId)).status).toBe('confirmed');
  });

  test('a bad signature returns 400 and changes nothing', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    const payment = razorpayPayment(orderId, PRICE);

    await webhook('payment.captured', payment, { signature: 'a'.repeat(64) }).expect(400);
    await webhook('payment.captured', payment, { signature: 'nonsense' }).expect(400);
    await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').send('{}').expect(400);

    // Signed, then one value changed: the signature no longer matches.
    const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: payment } } });
    const signature = sign(WEBHOOK_SECRET, raw);
    await webhook(null, null, { raw: raw.replace(`"amount":${PRICE}`, '"amount":1'), signature }).expect(400);

    expect((await Booking.findById(bookingId)).status).toBe('pending');
    expect(await WebhookEvent.countDocuments()).toBe(0);
  });

  test('the same webhook delivered twice books once', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    const payment = razorpayPayment(orderId, PRICE);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await webhook('payment.captured', payment, { eventId: 'evt_same' }).expect(200);
    const first = await Booking.findById(bookingId);
    await webhook('payment.captured', payment, { eventId: 'evt_same' }).expect(200);

    expect(log).toHaveBeenCalledWith('Razorpay webhook duplicate'); // the second was skipped
    log.mockRestore();
    expect(await WebhookEvent.countDocuments({ eventId: 'evt_same' })).toBe(1);
    const second = await Booking.findById(bookingId);
    expect(second.status).toBe('confirmed');
    expect(second.confirmedAt).toEqual(first.confirmedAt);
    expect(await Booking.countDocuments({ status: 'confirmed' })).toBe(1);
  });

  test('payment.failed marks the payment failed, and a later success still confirms', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);

    await webhook('payment.failed', razorpayPayment(orderId, PRICE, { status: 'failed' })).expect(200);
    expect((await Payment.findOne({ booking: bookingId })).status).toBe('failed');
    expect((await Booking.findById(bookingId)).status).toBe('pending');

    // Same order, second attempt.
    await webhook('payment.captured', razorpayPayment(orderId, PRICE)).expect(200);
    expect((await Payment.findOne({ booking: bookingId })).status).toBe('paid');
  });

  test('payment.failed never overwrites a paid payment', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    await webhook('payment.captured', razorpayPayment(orderId, PRICE)).expect(200);

    await webhook('payment.failed', razorpayPayment(orderId, PRICE, { status: 'failed' })).expect(200);
    expect((await Payment.findOne({ booking: bookingId })).status).toBe('paid');
  });

  test('an order that is not ours gets 200 and changes nothing', async () => {
    jest.spyOn(console, 'log').mockImplementationOnce(() => {});
    await webhook('payment.captured', razorpayPayment('order_unknown', PRICE)).expect(200);
    expect(await Booking.countDocuments({ status: 'confirmed' })).toBe(0);
  });
});

// ---- Both paths at once ----

test('client verify and webhook at the same moment book once', async () => {
  // 3 rounds of 2 seats: booked seats count toward the 6-seat limit.
  for (let round = 0; round < 3; round++) {
    const list = [seats[round * 2], seats[round * 2 + 1]];
    const { bookingId, orderId } = await bookingWithOrder(list);
    const payment = razorpayPayment(orderId, 2 * PRICE);

    const [fromClient] = await Promise.all([
      verify(bookingId, orderId, payment.id).expect(200),
      webhook('payment.captured', payment).expect(200),
    ]);

    expect(fromClient.body.booking.status).toBe('confirmed');
    const booking = await Booking.findById(bookingId);
    expect(booking.status).toBe('confirmed');
    const saved = await Payment.findOne({ booking: bookingId });
    expect(saved.status).toBe('paid');
    expect(saved.paymentId).toBe(payment.id);
    for (const seat of list) {
      const s = await Seat.findById(seat._id);
      expect(s.status).toBe('booked');
      expect(String(s.booking)).toBe(bookingId);
    }
  }
  expect(await Booking.countDocuments({ status: 'confirmed' })).toBe(3);
  expect(razorpayApi.refundPayment).not.toHaveBeenCalled();
});

// ---- Amount and currency ----

describe('amount mismatch', () => {
  test('a webhook with the wrong amount books nothing and is refunded', async () => {
    const list = seats.slice(0, 2);
    const { bookingId, orderId } = await bookingWithOrder(list);
    const payment = razorpayPayment(orderId, PRICE); // half of what is owed
    jest.spyOn(console, 'log').mockImplementationOnce(() => {});

    await webhook('payment.captured', payment).expect(200); // 200 so Razorpay doesn't retry

    await expectNothingBooked(bookingId, list);
    const refunded = await waitForPayment(bookingId, 'refunded');
    expect(refunded.paymentId).toBe(payment.id);
    expect(refunded.refundId).toBe(`rfnd_${payment.id}`);
    expect(razorpayApi.refundPayment).toHaveBeenCalledTimes(1);
    expect(razorpayApi.refundPayment).toHaveBeenCalledWith(payment.id);
  });

  test('the client path checks the amount and currency Razorpay reports', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    const payment = razorpayPayment(orderId, PRICE, { currency: 'USD' });

    const res = await verify(bookingId, orderId, payment.id).expect(409);

    expect(res.body.message).toMatch(/did not match.*will be refunded/);
    await expectNothingBooked(bookingId, [seats[0]]);
    await waitForPayment(bookingId, 'refunded');
  });
});

// ---- Paid after the hold expired ----

describe('late payment', () => {
  test('paid after the holds expired: books nothing, marked for refund, refunded once', async () => {
    const list = seats.slice(0, 2);
    const { bookingId, orderId } = await bookingWithOrder(list);
    await Seat.updateMany({ event: eventId }, { holdExpiresAt: new Date(Date.now() - 1000) });
    const payment = razorpayPayment(orderId, 2 * PRICE);
    jest.spyOn(console, 'log').mockImplementation(() => {});

    // Both paths arrive. Only one may start the refund.
    const [fromWebhook, fromClient] = await Promise.all([
      webhook('payment.captured', payment),
      verify(bookingId, orderId, payment.id),
    ]);
    console.log.mockRestore();

    expect(fromWebhook.status).toBe(200);
    expect(fromClient.status).toBe(409);
    expect(fromClient.body.message).toMatch(/nothing was booked.*will be refunded/);
    await expectNothingBooked(bookingId, list);
    expect((await Booking.findById(bookingId)).status).toBe('expired');

    const refunded = await waitForPayment(bookingId, 'refunded');
    expect(refunded.paymentId).toBe(payment.id);
    expect(razorpayApi.refundPayment).toHaveBeenCalledTimes(1);
  });

  test('five notices of the same late payment at once start one refund', async () => {
    for (let round = 0; round < 5; round++) {
      jest.clearAllMocks();
      const { bookingId, orderId } = await bookingWithOrder([seats[round]]);
      await Seat.updateMany({ event: eventId }, { holdExpiresAt: new Date(Date.now() - 1000) });
      const payment = razorpayPayment(orderId, PRICE);

      // Called directly so all five really overlap and all see a late payment.
      const results = await Promise.allSettled(
        [1, 2, 3, 4, 5].map(() =>
          bookingService.confirmPayment(orderId, payment.id, { amountPaise: PRICE, currency: 'INR' })
        )
      );

      expect(results.every((result) => result.status === 'rejected')).toBe(true);
      await waitForPayment(bookingId, 'refunded');
      expect(razorpayApi.refundPayment).toHaveBeenCalledTimes(1);
    }
  });

  test('a refund that fails is retried later by the timer', async () => {
    const { bookingId, orderId } = await bookingWithOrder([seats[0]]);
    await Seat.updateMany({ event: eventId }, { holdExpiresAt: new Date(Date.now() - 1000) });
    razorpayApi.refundPayment.mockRejectedValueOnce(new Error('payment not captured yet'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementationOnce(() => {});

    await webhook('payment.captured', razorpayPayment(orderId, PRICE)).expect(200);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await Payment.findOne({ booking: bookingId })).status).toBe('refund_due');

    // Not yet: the last attempt was less than a minute ago.
    await retryRefunds();
    expect(razorpayApi.refundPayment).toHaveBeenCalledTimes(1);

    await Payment.updateOne({ booking: bookingId }, { refundAttemptedAt: new Date(Date.now() - 2 * 60 * 1000) });
    await retryRefunds();
    expect((await Payment.findOne({ booking: bookingId })).status).toBe('refunded');
    expect(razorpayApi.refundPayment).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
