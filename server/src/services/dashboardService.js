const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Seat = require('../models/Seat');
const { viewerOf, findEventFor } = require('./eventAccess');

// Numbers for the organizer dashboard, worked out by MongoDB with
// aggregation pipelines, so we never load every seat or booking into
// JavaScript.
//
// Callers must check ownership FIRST and pass only event ids the organizer
// owns: these pipelines don't filter by university or organizer themselves.

const RECENT_LIMIT = 10;

// For each event id: seats, sales, check-ins and refunds.
// Returns a Map from event id (string) to its numbers.
async function salesFor(eventIds, now = new Date()) {
  // Unlike find(), aggregate() doesn't convert strings to ObjectIds.
  const ids = eventIds.map((id) => new mongoose.Types.ObjectId(String(id)));

  const [seats, sales, refunds] = await Promise.all([
    // Seats by status. Uses the { event, label } index.
    Seat.aggregate([
      { $match: { event: { $in: ids } } },
      {
        $group: {
          _id: '$event',
          total: { $sum: 1 },
          booked: { $sum: { $cond: [{ $eq: ['$status', 'booked'] }, 1, 0] } },
          // A hold past its end time is available, as everywhere else.
          held: {
            $sum: { $cond: [{ $and: [{ $eq: ['$status', 'held'] }, { $gt: ['$holdExpiresAt', now] }] }, 1, 0] },
          },
        },
      },
      { $addFields: { available: { $subtract: ['$total', { $add: ['$booked', '$held'] }] } } },
    ]),

    // Confirmed bookings only: pending, expired and cancelled ones never
    // made money. Uses the { event, createdAt } index.
    Booking.aggregate([
      { $match: { event: { $in: ids }, status: 'confirmed' } },
      {
        $group: {
          _id: '$event',
          bookings: { $sum: 1 },
          seatsSold: { $sum: { $size: '$seatLabels' } },
          revenuePaise: { $sum: '$amountPaise' },
          // One QR admits the whole booking, so check-ins count its seats.
          checkedInBookings: { $sum: { $cond: [{ $ifNull: ['$checkedInAt', false] }, 1, 0] } },
          checkedInSeats: { $sum: { $cond: [{ $ifNull: ['$checkedInAt', false] }, { $size: '$seatLabels' }, 0] } },
        },
      },
    ]),

    // Refunds: money that arrived for a booking that was NOT confirmed
    // (holds expired, wrong amount, booking inactive). A confirmed booking is
    // never refunded, so these are never part of revenue. Refunds are rare,
    // so we start from them (the { status, refundAttemptedAt } index) and
    // look up their bookings, instead of reading every booking.
    Payment.aggregate([
      { $match: { status: { $in: ['refund_due', 'refunded'] } } },
      {
        $lookup: {
          from: 'bookings',
          localField: 'booking',
          foreignField: '_id',
          as: 'booking',
          pipeline: [{ $project: { event: 1 } }],
        },
      },
      { $unwind: '$booking' },
      { $match: { 'booking.event': { $in: ids } } },
      {
        $group: {
          _id: '$booking.event',
          refunds: { $sum: 1 },
          refundedPaise: { $sum: { $cond: [{ $eq: ['$status', 'refunded'] }, '$amountPaise', 0] } },
          refundDuePaise: { $sum: { $cond: [{ $eq: ['$status', 'refund_due'] }, '$amountPaise', 0] } },
        },
      },
    ]),
  ]);

  const byId = (rows) => new Map(rows.map(({ _id, ...rest }) => [String(_id), rest]));
  const seatRows = byId(seats);
  const saleRows = byId(sales);
  const refundRows = byId(refunds);

  return new Map(
    ids.map((id) => {
      const key = String(id);
      const sale = saleRows.get(key) ?? {};
      const seatsSold = sale.seatsSold ?? 0;
      const checkedInSeats = sale.checkedInSeats ?? 0;
      return [
        key,
        {
          total: 0,
          available: 0,
          held: 0,
          booked: 0,
          ...seatRows.get(key),
          bookings: sale.bookings ?? 0,
          seatsSold,
          revenuePaise: sale.revenuePaise ?? 0,
          checkedInBookings: sale.checkedInBookings ?? 0,
          checkedInSeats,
          // Whole percent; 0 when nothing is sold yet.
          checkedInPercent: seatsSold ? Math.round((checkedInSeats / seatsSold) * 100) : 0,
          refunds: 0,
          refundedPaise: 0,
          refundDuePaise: 0,
          ...refundRows.get(key),
        },
      ];
    })
  );
}

// The latest bookings of one event, any status, with the buyer's name only.
function recentBookings(eventId, now) {
  return Booking.aggregate([
    { $match: { event: eventId } },
    { $sort: { createdAt: -1 } },
    { $limit: RECENT_LIMIT },
    {
      $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1 } }] },
    },
    {
      $project: {
        _id: 0,
        id: '$_id',
        name: { $first: '$user.name' },
        seatLabels: 1,
        amountPaise: 1,
        createdAt: 1,
        // A pending booking past its time shows as expired, like everywhere else.
        status: {
          $cond: [{ $and: [{ $eq: ['$status', 'pending'] }, { $lte: ['$expiresAt', now] }] }, 'expired', '$status'],
        },
      },
    },
  ]);
}

// The latest check-ins of one event, with who was admitted and who scanned.
function recentCheckIns(eventId) {
  return Booking.aggregate([
    { $match: { event: eventId, checkedInAt: { $exists: true } } },
    { $sort: { checkedInAt: -1 } },
    { $limit: RECENT_LIMIT },
    {
      $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1 } }] },
    },
    {
      $lookup: { from: 'users', localField: 'checkedInBy', foreignField: '_id', as: 'by', pipeline: [{ $project: { name: 1 } }] },
    },
    {
      $project: {
        _id: 0,
        id: '$_id',
        name: { $first: '$user.name' },
        seatLabels: 1,
        checkedInAt: 1,
        checkedInBy: { $first: '$by.name' },
      },
    },
  ]);
}

// One event's dashboard. Only its organizer: 403 for anyone else in the
// university, 404 for another university (findEventFor).
async function getEventDashboard(eventId, user) {
  const event = await findEventFor(viewerOf(user), eventId, 'manage');
  const now = new Date();
  const [sales, bookings, checkIns] = await Promise.all([
    salesFor([event._id], now),
    recentBookings(event._id, now),
    recentCheckIns(event._id),
  ]);
  return {
    event: {
      id: event._id,
      title: event.title,
      venue: event.venue,
      startsAt: event.startsAt,
      status: event.status,
      category: event.category,
      coverImageUrl: event.coverImageUrl ?? null,
      pricePaise: event.pricePaise,
    },
    sales: sales.get(String(event._id)),
    recentBookings: bookings,
    recentCheckIns: checkIns,
  };
}

module.exports = { salesFor, getEventDashboard };
