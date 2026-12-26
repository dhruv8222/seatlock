const express = require('express');
const { checkout, listMyBookings, getBooking, pay, reserve, cancel } = require('../controllers/bookingController');
const { createRazorpayOrder, verifyRazorpayPayment } = require('../controllers/paymentController');
const { requireAuth } = require('../middlewares/auth');
const { validateCheckout, validatePayment, validateRazorpayVerify } = require('../middlewares/validate');

const router = express.Router();

router.use(requireAuth); // every booking route needs a logged-in user

router.post('/checkout', validateCheckout, checkout);
router.get('/mine', listMyBookings); // before /:id, or "mine" would be read as an id
router.get('/:id', getBooking);

// Free bookings: confirm without payment, or give the seats back.
router.post('/:id/reserve', reserve);
router.post('/:id/cancel', cancel);

// Razorpay: create (or reuse) the order, then verify Checkout's signature.
router.post('/:id/razorpay-order', createRazorpayOrder);
router.post('/:id/razorpay-verify', validateRazorpayVerify, verifyRazorpayPayment);

// Simulated payment. Refused (404) for any booking that uses Razorpay.
router.post('/:id/pay', validatePayment, pay);

module.exports = router;
