const express = require('express');
const {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
} = require('../controllers/eventController');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { validateEvent } = require('../middlewares/validate');

const router = express.Router();
const organizerOnly = [requireAuth, requireRole('organizer')];

router.get('/', listEvents);
router.get('/:id', getEvent);
router.post('/', organizerOnly, validateEvent, createEvent);
router.put('/:id', organizerOnly, validateEvent, updateEvent);
router.delete('/:id', organizerOnly, deleteEvent);

module.exports = router;
