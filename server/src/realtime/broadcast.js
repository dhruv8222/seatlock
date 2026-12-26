const Seat = require('../models/Seat');

// Set by socket.js when the server starts. In tests that only use the
// Express app, and in scripts, it stays null and these functions do nothing.
let io = null;

function setIo(server) {
  io = server;
}

const roomFor = (eventId) => `event:${eventId}`;

// Call these only AFTER the database change has committed, never inside a
// transaction callback: MongoDB may rerun or roll back that callback.

// Sends the current status of these seats, read fresh from the database.
// Only id and status go out, the same message for everyone, so it can
// never say who holds a seat.
async function publishSeats(eventId, seatIds) {
  if (!io || seatIds.length === 0) return;
  try {
    const seats = await Seat.find({ _id: { $in: seatIds }, event: eventId })
      .select('status holdExpiresAt')
      .lean();
    const now = new Date();
    io.to(roomFor(eventId)).emit('seats:update', {
      eventId: String(eventId),
      seats: seats.map((seat) => ({
        id: String(seat._id),
        // An expired hold counts as available, like in the seat map.
        status: seat.status === 'held' && seat.holdExpiresAt <= now ? 'available' : seat.status,
      })),
    });
  } catch (err) {
    // The change is already saved. A missed message is fixed by the next refetch.
    console.error('Could not send seat update:', err.message);
  }
}

// The layout changed, so every seat id is new: clients refetch the map.
function publishSeatsReset(eventId) {
  if (io) io.to(roomFor(eventId)).emit('seats:reset', { eventId: String(eventId) });
}

// "Something changed for this event" (a check-in, a refund). It carries only
// the event id, so it is safe for everyone in the room. The organizer's
// dashboard reacts by re-fetching its numbers through the owner-only API.
function publishActivity(eventId) {
  if (io) io.to(roomFor(eventId)).emit('event:activity', { eventId: String(eventId) });
}

function publishEventDeleted(eventId) {
  if (io) io.to(roomFor(eventId)).emit('event:deleted', { eventId: String(eventId) });
}

module.exports = { setIo, roomFor, publishSeats, publishSeatsReset, publishActivity, publishEventDeleted };
