const seatService = require('../services/seatService');

async function getSeatMap(req, res) {
  const seats = await seatService.getSeatMap(req.params.eventId, req.user?._id);
  res.json({ seats });
}

async function holdSeat(req, res) {
  const { eventId, seatId } = req.params;
  const seat = await seatService.holdSeat(eventId, seatId, req.user._id);
  res.json({ seat });
}

async function releaseSeat(req, res) {
  const { eventId, seatId } = req.params;
  await seatService.releaseSeat(eventId, seatId, req.user._id);
  res.status(204).end();
}

module.exports = { getSeatMap, holdSeat, releaseSeat };
