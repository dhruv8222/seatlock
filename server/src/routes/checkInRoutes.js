const express = require('express');
const { listCheckInEvents } = require('../controllers/checkInController');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// The check-in itself is POST /api/events/:id/check-in (eventRoutes.js).
router.get('/events', requireAuth, listCheckInEvents);

module.exports = router;
