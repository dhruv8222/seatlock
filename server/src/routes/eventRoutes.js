const express = require('express');
const {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
} = require('../controllers/eventController');
const { listVolunteers, addVolunteer, removeVolunteer } = require('../controllers/volunteerController');
const { checkIn } = require('../controllers/checkInController');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { checkInLimiter } = require('../middlewares/rateLimit');
const { validateEvent, validateVolunteer, validateCheckIn } = require('../middlewares/validate');

const router = express.Router();
const organizerOnly = [requireAuth, requireRole('organizer')];

router.get('/', listEvents);
router.get('/:id', getEvent);
router.post('/', organizerOnly, validateEvent, createEvent);
router.put('/:id', organizerOnly, validateEvent, updateEvent);
router.delete('/:id', organizerOnly, deleteEvent);

// Volunteers: only the event's own organizer (checked in the service).
router.get('/:id/volunteers', organizerOnly, listVolunteers);
router.post('/:id/volunteers', organizerOnly, validateVolunteer, addVolunteer);
router.delete('/:id/volunteers/:userId', organizerOnly, removeVolunteer);

// Check-in: the organizer or an assigned volunteer (checked in the service).
// Rate limited first, so even refused requests count.
router.post('/:id/check-in', requireAuth, checkInLimiter, validateCheckIn, checkIn);

module.exports = router;
