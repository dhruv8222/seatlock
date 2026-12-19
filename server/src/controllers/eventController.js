const Event = require('../models/Event');
const { AppError } = require('../middlewares/errorHandler');

// Shared by update and delete: the event must exist and belong to this user.
async function findOwnedEvent(eventId, user) {
  const event = await Event.findById(eventId);
  if (!event) throw new AppError(404, 'Event not found');
  // ObjectIds are objects, so compare with equals(), not ===
  if (!event.organizer.equals(user._id)) {
    throw new AppError(403, 'You can only change your own events');
  }
  return event;
}

async function listEvents(req, res) {
  const events = await Event.find({ startsAt: { $gt: new Date() } })
    .sort({ startsAt: 1 })
    .populate('organizer', 'name');
  res.json({ events });
}

async function getEvent(req, res) {
  const event = await Event.findById(req.params.id).populate('organizer', 'name');
  if (!event) throw new AppError(404, 'Event not found');
  res.json({ event });
}

async function createEvent(req, res) {
  // The owner comes from the session, never from the request body.
  const event = await Event.create({ ...req.body, organizer: req.user._id });
  res.status(201).json({ event });
}

async function updateEvent(req, res) {
  const event = await findOwnedEvent(req.params.id, req.user);
  event.set(req.body);
  await event.save();
  res.json({ event });
}

async function deleteEvent(req, res) {
  const event = await findOwnedEvent(req.params.id, req.user);
  await event.deleteOne();
  res.status(204).end();
}

module.exports = { listEvents, getEvent, createEvent, updateEvent, deleteEvent };
