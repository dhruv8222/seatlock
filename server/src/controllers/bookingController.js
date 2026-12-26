const bookingService = require('../services/bookingService');

async function checkout(req, res) {
  const { eventId, seatIds } = req.body;
  const { booking, created } = await bookingService.checkout(req.user, eventId, seatIds);
  res.status(created ? 201 : 200).json({ booking });
}

async function listMyBookings(req, res) {
  const bookings = await bookingService.getMyBookings(req.user._id);
  res.json({ bookings });
}

async function getBooking(req, res) {
  const booking = await bookingService.getBooking(req.params.id, req.user._id);
  res.json({ booking });
}

async function pay(req, res) {
  const booking = await bookingService.simulatePayment(req.params.id, req.user._id, req.body.outcome);
  res.json({ booking });
}

async function reserve(req, res) {
  const booking = await bookingService.reserveFreeBooking(req.params.id, req.user._id);
  res.json({ booking });
}

async function cancel(req, res) {
  const booking = await bookingService.cancelFreeBooking(req.params.id, req.user._id);
  res.json({ booking });
}

module.exports = { checkout, listMyBookings, getBooking, pay, reserve, cancel };
