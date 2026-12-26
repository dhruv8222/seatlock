const Booking = require('../models/Booking');
const Event = require('../models/Event');
const Volunteer = require('../models/Volunteer');
const { normalizeTicketCode } = require('../utils/ticketCode');
const { AppError } = require('../middlewares/errorHandler');

const DAY_MS = 24 * 60 * 60 * 1000;

// The event's organizer, or a volunteer assigned to THIS event.
// Decided by the Volunteer rows, never by the role alone.
async function canCheckIn(event, userId) {
  if (event.organizer.equals(userId)) return true;
  return Boolean(await Volunteer.exists({ event: event._id, user: userId }));
}

// Events I can check in for: upcoming, or started in the last day.
async function listCheckInEvents(userId) {
  const assigned = await Volunteer.find({ user: userId }).distinct('event');
  return Event.find({
    startsAt: { $gt: new Date(Date.now() - DAY_MS) },
    $or: [{ organizer: userId }, { _id: { $in: assigned } }],
  })
    .sort({ startsAt: 1 })
    .select('title venue startsAt');
}

// Only what the volunteer needs at the door.
function toResult(booking) {
  return {
    attendee: { name: booking.user?.name ?? 'Unknown' },
    seatLabels: booking.seatLabels,
    checkedInAt: booking.checkedInAt,
  };
}

async function checkIn(eventId, rawCode, userId) {
  const event = await Event.findById(eventId);
  if (!event) throw new AppError(404, 'Event not found');
  if (!(await canCheckIn(event, userId))) {
    throw new AppError(403, 'You are not a volunteer for this event');
  }

  // Anything that can't be a code (e.g. some other QR) is just "unknown".
  const ticketCode = normalizeTicketCode(rawCode);
  if (!ticketCode) throw new AppError(404, 'Unknown ticket', { reason: 'unknown_code' });

  // ONE atomic update. If 10 scans arrive together, only the first still
  // matches "not checked in", so exactly one succeeds.
  const booking = await Booking.findOneAndUpdate(
    { event: eventId, ticketCode, status: 'confirmed', checkedInAt: { $exists: false } },
    { $set: { checkedInAt: new Date(), checkedInBy: userId } },
    { returnDocument: 'after' }
  ).populate('user', 'name');
  if (booking) return { result: 'checked_in', ...toResult(booking) };

  // No match. This read only explains why; it never decides anything.
  const found = await Booking.findOne({ ticketCode }).populate('user', 'name');
  if (!found) throw new AppError(404, 'Unknown ticket', { reason: 'unknown_code' });

  if (!found.event.equals(event._id)) {
    const other = await Event.findById(found.event).select('title');
    throw new AppError(409, `This ticket is for another event${other ? `: ${other.title}` : ''}`, {
      reason: 'wrong_event',
      otherEvent: other?.title ?? null,
    });
  }
  if (found.status !== 'confirmed') {
    throw new AppError(409, `This booking is not confirmed (${found.status})`, {
      reason: 'not_confirmed',
      status: found.status,
    });
  }
  // The time is sent as a date; the browser shows it in its own time zone.
  throw new AppError(409, 'Already checked in', { reason: 'already_checked_in', ...toResult(found) });
}

module.exports = { listCheckInEvents, checkIn };
