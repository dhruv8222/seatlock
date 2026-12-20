const eventService = require('../services/eventService');

async function listEvents(req, res) {
  const events = await eventService.listUpcomingEvents();
  res.json({ events });
}

async function getEvent(req, res) {
  const event = await eventService.getEvent(req.params.id);
  res.json({ event });
}

async function createEvent(req, res) {
  // The owner comes from the session, never from the request body.
  const event = await eventService.createEvent(req.body, req.user._id);
  res.status(201).json({ event });
}

async function updateEvent(req, res) {
  const event = await eventService.updateEvent(req.params.id, req.body, req.user._id);
  res.json({ event });
}

async function deleteEvent(req, res) {
  await eventService.deleteEvent(req.params.id, req.user._id);
  res.status(204).end();
}

module.exports = { listEvents, getEvent, createEvent, updateEvent, deleteEvent };
