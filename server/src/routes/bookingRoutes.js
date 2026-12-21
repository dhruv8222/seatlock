const express = require('express');
const { checkout, listMyBookings, getBooking, pay } = require('../controllers/bookingController');
const { requireAuth } = require('../middlewares/auth');
const { validateCheckout, validatePayment } = require('../middlewares/validate');

const router = express.Router();

router.use(requireAuth); // every booking route needs a logged-in user

router.post('/checkout', validateCheckout, checkout);
router.get('/mine', listMyBookings); // before /:id, or "mine" would be read as an id
router.get('/:id', getBooking);

// TODO(stage 5): replace this simulated payment route with Razorpay.
// The Razorpay webhook should call bookingService.confirmPayment.
router.post('/:id/pay', validatePayment, pay);

module.exports = router;
