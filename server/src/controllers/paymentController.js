const paymentService = require('../services/paymentService');

function getConfig(req, res) {
  res.json(paymentService.getConfig());
}

async function createRazorpayOrder(req, res) {
  const order = await paymentService.createRazorpayOrder(req.params.id, req.user._id);
  res.json(order);
}

async function verifyRazorpayPayment(req, res) {
  const booking = await paymentService.verifyCheckoutPayment(req.params.id, req.user._id, req.body);
  res.json({ booking });
}

// req.body is the raw Buffer here (express.raw), so the signature can be checked.
async function webhook(req, res) {
  const result = await paymentService.handleWebhook(
    req.body,
    req.get('X-Razorpay-Signature'),
    req.get('X-Razorpay-Event-Id')
  );
  if (result !== 'processed') console.log(`Razorpay webhook ${result}`);
  res.status(200).json({ ok: true });
}

module.exports = { getConfig, createRazorpayOrder, verifyRazorpayPayment, webhook };
