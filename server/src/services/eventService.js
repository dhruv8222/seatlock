const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Community = require('../models/Community');
const Event = require('../models/Event');
const Seat = require('../models/Seat');
const University = require('../models/University');
const Volunteer = require('../models/Volunteer');
const { createSeats, deleteSeats } = require('./seatService');
const { viewerOf, findEventFor } = require('./eventAccess');
const { AppError } = require('../middlewares/errorHandler');
const { publishSeatsReset, publishEventDeleted } = require('../realtime/broadcast');
const { salesFor } = require('./dashboardService');

// draft -> published, draft -> cancelled, published -> cancelled.
const ALLOWED_STATUS_CHANGES = {
  draft: ['draft', 'published', 'cancelled'],
  published: ['published', 'cancelled'],
  cancelled: ['cancelled'],
};

const PUBLIC_FIELDS = 'name';

// Published, upcoming events of the viewer's university.
function listUpcomingEvents(viewer) {
  if (!viewer.universityId) throw new AppError(400, 'Choose a university first', { reason: 'no_university' });
  return Event.find({ university: viewer.universityId, status: 'published', startsAt: { $gt: new Date() } })
    .sort({ startsAt: 1 })
    .populate('organizer', PUBLIC_FIELDS)
    .populate('community', 'name type');
}

// An organizer's own events, every status, so drafts can be found again,
// each with its sales numbers. The query picks only MY events in MY
// university, so salesFor only ever sees ids I own.
async function listMyEvents(user) {
  const events = await Event.find({ university: user.university, organizer: user._id })
    .sort({ startsAt: 1 })
    .populate('community', 'name type');
  const sales = await salesFor(events.map((event) => event._id));
  return events.map((event) => ({ ...event.toJSON(), sales: sales.get(String(event._id)) }));
}

async function getEvent(viewer, eventId) {
  const event = await findEventFor(viewer, eventId, 'view');
  return event.populate([
    { path: 'organizer', select: PUBLIC_FIELDS },
    { path: 'community', select: 'name type' },
  ]);
}

// The community must be one of the organizer's own, in their university.
// Schools must exist in that university.
async function checkEventLinks(data, user, session) {
  const mine = (user.communities ?? []).some((id) => id.equals(data.community));
  const community = mine
    ? await Community.findOne({ _id: data.community, university: user.university }).session(session)
    : null;
  if (!community) throw new AppError(403, 'You can only create events for your own communities');

  if (data.eligibility.schools.length) {
    const university = await University.findById(user.university).select('schools').session(session);
    const known = new Set(university.schools.map((school) => school.code));
    const unknown = data.eligibility.schools.filter((code) => !known.has(code));
    if (unknown.length) throw new AppError(400, `Unknown school: ${unknown.join(', ')}`);
  }
}

// The functions below change an event and its seats together. A transaction
// makes that all-or-nothing. MongoDB may run the callback again after a
// conflict, so everything is loaded inside it.

async function createEvent(data, user) {
  if (data.status === 'cancelled') throw new AppError(400, 'A new event can be a draft or published');
  let event;
  await mongoose.connection.transaction(async (session) => {
    await checkEventLinks(data, user, session);
    // The university and organizer come from the session, never the body.
    event = new Event({ ...data, organizer: user._id, university: user.university });
    await event.save({ session });
    await createSeats(event, session);
  });
  return event;
}

async function updateEvent(eventId, data, user) {
  let event;
  let layoutChanged = false;
  let cancelled = false;
  await mongoose.connection.transaction(async (session) => {
    event = await findEventFor(viewerOf(user), eventId, 'manage', session);
    if (!ALLOWED_STATUS_CHANGES[event.status].includes(data.status)) {
      throw new AppError(409, `A ${event.status} event can't become ${data.status}`);
    }
    await checkEventLinks(data, user, session);
    cancelled = event.status !== 'cancelled' && data.status === 'cancelled';

    event.set(data);
    layoutChanged = event.isModified('rows') || event.isModified('seatsPerRow');
    await event.save({ session });

    if (cancelled) await cancelEvent(event, session);
    else if (layoutChanged) {
      await deleteSeats(eventId, session); // throws 409 if any seat is in use
      await createSeats(event, session);
    }
  });
  // After the commit. The seat map must reload either way.
  if (layoutChanged || cancelled) publishSeatsReset(eventId);
  return event;
}

// Refunds for sold tickets come in a later stage, so until then an event
// with confirmed bookings can't be cancelled.
async function cancelEvent(event, session) {
  if (await Booking.exists({ event: event._id, status: 'confirmed' }).session(session)) {
    throw new AppError(409, "This event has confirmed bookings, so it can't be cancelled yet");
  }
  await Seat.updateMany(
    { event: event._id, status: 'held' },
    { $set: { status: 'available' }, $unset: { heldBy: 1, holdExpiresAt: 1 } },
    { session }
  );
  await Booking.updateMany({ event: event._id, status: 'pending' }, { status: 'cancelled' }, { session });
}

async function deleteEvent(eventId, user) {
  await mongoose.connection.transaction(async (session) => {
    const event = await findEventFor(viewerOf(user), eventId, 'manage', session);
    await deleteSeats(eventId, session); // throws 409 if any seat is in use
    await Volunteer.deleteMany({ event: eventId }, { session });
    await Event.deleteOne({ _id: event._id, university: event.university }, { session });
  });
  publishEventDeleted(eventId);
}

module.exports = { listUpcomingEvents, listMyEvents, getEvent, createEvent, updateEvent, deleteEvent };
