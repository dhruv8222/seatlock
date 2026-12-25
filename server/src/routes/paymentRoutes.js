const express = require('express');
const { getConfig, webhook } = require('../controllers/paymentController');

const router = express.Router();

router.get('/config', getConfig);

// No login: Razorpay calls this, and the signature proves it.
// express.raw keeps the exact bytes, which the signature is made from.
// This router is mounted before express.json() in app.js for that reason.
router.post('/webhook', express.raw({ type: 'application/json', limit: '1mb' }), webhook);

module.exports = router;
