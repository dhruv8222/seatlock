const env = require('../src/config/env');
const razorpayApi = require('../src/payments/razorpayApi');

// The real Razorpay client, with fetch faked: no network is used.
jest.replaceProperty(env, 'razorpay', { keyId: 'rzp_test_dummy', keySecret: 'test_key_secret', webhookSecret: 'x' });

afterEach(() => jest.restoreAllMocks());

test('a 429 is one request (no automatic retry) and the error carries the status', async () => {
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ error: { description: 'Too many requests' } }), { status: 429 }),
  );

  const err = await razorpayApi.createOrder({ amountPaise: 19900, bookingId: 'b1' }).catch((e) => e);

  expect(err.status).toBe(429);
  expect(err.message).toBe('Razorpay POST /orders failed (429): Too many requests');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a successful order is returned as Razorpay sent it', async () => {
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ id: 'order_1', amount: 19900, currency: 'INR' }), { status: 200 }),
  );

  const order = await razorpayApi.createOrder({ amountPaise: 19900, bookingId: 'b1' });

  expect(order.id).toBe('order_1');
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('https://api.razorpay.com/v1/orders');
  expect(JSON.parse(options.body)).toEqual({ amount: 19900, currency: 'INR', notes: { bookingId: 'b1' } });
});
