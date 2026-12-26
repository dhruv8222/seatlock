const mongoose = require('mongoose');
const Event = require('../models/Event');
const Volunteer = require('../models/Volunteer');
const { createSeats, deleteSeats } = require('./seatService');
const { AppError } = require('../middlewares/errorHandler');
const { publishSeatsReset, publishEventDeleted } = require('../realtime/broadcast');

// Shared by update and delete: the event must exist and belong to this user.
async function findOwnedEvent(eventId, userId, session) {
  const event = await Event.findById(eventId).session(session);
  if (!event) throw new AppError(404, 'Event not found');
  // ObjectIds are objects, so compare with equals(), not ===
  if (!event.organizer.equals(userId)) {
    throw new AppError(403, 'You can only change your own events');
  }
  return event;
}

function listUpcomingEvents() {
  return Event.find({ startsAt: { $gt: new Date() } })
    .sort({ startsAt: 1 })
    .populate('organizer', 'name');
}

async function getEvent(eventId) {
  const event = await Event.findById(eventId).populate('organizer', 'name');
  if (!event) throw new AppError(404, 'Event not found');
  return event;
}

// The functions below change an event and its seats together. A transaction
// makes that all-or-nothing. MongoDB may run the callback again after a
// conflict, so everything is loaded inside it.

async function createEvent(data, organizerId) {
  let event;
  await mongoose.connection.transaction(async (session) => {
    event = new Event({ ...data, organizer: organizerId });
    await event.save({ session });
    await createSeats(event, session);
  });
  return event;
}

async function updateEvent(eventId, data, userId) {
  let event;
  let layoutChanged = false;
  await mongoose.connection.transaction(async (session) => {
    event = await findOwnedEvent(eventId, userId, session);
    event.set(data);
    layoutChanged = event.isModified('rows') || event.isModified('seatsPerRow');
    await event.save({ session });

    if (layoutChanged) {
      await deleteSeats(eventId, session); // throws 409 if any seat is in use
      await createSeats(event, session);
    }
  });
  // After the commit. The seat ids are all new, so clients refetch.
  if (layoutChanged) publishSeatsReset(eventId);
  return event;
}

async function deleteEvent(eventId, userId) {
  await mongoose.connection.transaction(async (session) => {
    const event = await findOwnedEvent(eventId, userId, session);
    await deleteSeats(eventId, session); // throws 409 if any seat is in use
    await Volunteer.deleteMany({ event: eventId }, { session });
    await event.deleteOne({ session });
  });
  publishEventDeleted(eventId);
}

module.exports = { findOwnedEvent, listUpcomingEvents, getEvent, createEvent, updateEvent, deleteEvent };
