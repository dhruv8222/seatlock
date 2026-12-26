const express = require('express');
const {
  listEvents,
  listMyEvents,
  getEvent,
  getDashboard,
  createEvent,
  updateEvent,
  deleteEvent,
} = require('../controllers/eventController');
const { listVolunteers, addVolunteer, removeVolunteer } = require('../controllers/volunteerController');
const { checkIn } = require('../controllers/checkInController');
const { requireAuth, optionalAuth, requireRole } = require('../middlewares/auth');
const { checkInLimiter } = require('../middlewares/rateLimit');
const { validateEvent, validateVolunteer, validateCheckIn } = require('../middlewares/validate');

const router = express.Router();
const organizerOnly = [requireAuth, requireRole('organizer')];

// optionalAuth also works out the viewer's university (see auth.js).
router.get('/', optionalAuth, listEvents);
router.get('/mine', organizerOnly, listMyEvents); // before /:id
router.get('/:id', optionalAuth, getEvent);
// Sales and check-ins: only the event's own organizer (checked in the service).
router.get('/:id/dashboard', organizerOnly, getDashboard);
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
