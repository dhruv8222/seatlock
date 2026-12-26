const eventService = require('../services/eventService');
const dashboardService = require('../services/dashboardService');

async function listEvents(req, res) {
  const events = await eventService.listUpcomingEvents(req.viewer);
  res.json({ events });
}

async function listMyEvents(req, res) {
  const events = await eventService.listMyEvents(req.user);
  res.json({ events });
}

async function getEvent(req, res) {
  const event = await eventService.getEvent(req.viewer, req.params.id);
  res.json({ event });
}

async function getDashboard(req, res) {
  const dashboard = await dashboardService.getEventDashboard(req.params.id, req.user);
  res.json(dashboard);
}

async function createEvent(req, res) {
  // The owner and university come from the session, never from the body.
  const event = await eventService.createEvent(req.body, req.user);
  res.status(201).json({ event });
}

async function updateEvent(req, res) {
  const event = await eventService.updateEvent(req.params.id, req.body, req.user);
  res.json({ event });
}

async function deleteEvent(req, res) {
  await eventService.deleteEvent(req.params.id, req.user);
  res.status(204).end();
}

module.exports = { listEvents, listMyEvents, getEvent, getDashboard, createEvent, updateEvent, deleteEvent };
