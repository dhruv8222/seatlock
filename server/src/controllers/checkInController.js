const checkInService = require('../services/checkInService');

async function listCheckInEvents(req, res) {
  const events = await checkInService.listCheckInEvents(req.user._id);
  res.json({ events });
}

async function checkIn(req, res) {
  const result = await checkInService.checkIn(req.params.id, req.body.ticketCode, req.user._id);
  res.json(result);
}

module.exports = { listCheckInEvents, checkIn };
