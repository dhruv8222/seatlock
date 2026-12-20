const express = require('express');
const { getSeatMap, holdSeat, releaseSeat } = require('../controllers/seatController');
const { requireAuth, optionalAuth } = require('../middlewares/auth');

// mergeParams lets these routes read :eventId from the path in app.js.
const router = express.Router({ mergeParams: true });

router.get('/', optionalAuth, getSeatMap);
router.post('/:seatId/hold', requireAuth, holdSeat);
router.delete('/:seatId/hold', requireAuth, releaseSeat);

module.exports = router;
