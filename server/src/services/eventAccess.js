const mongoose = require('mongoose');
const Event = require('../models/Event');
const Volunteer = require('../models/Volunteer');
const { AppError } = require('../middlewares/errorHandler');

// THE way services load an event. It always scopes by the viewer's
// university, so another university's event is simply "not found".
//
// viewer: { user, universityId }. user is null for logged-out visitors.
// purpose:
//   'view'    - see it (drafts only for their organizer)
//   'hold'    - hold seats   (must be published)
//   'book'    - check out    (must be published)
//   'manage'  - edit, delete, volunteers (its organizer only)
//   'checkin' - check in tickets (its organizer or an assigned volunteer)

const notFound = () => new AppError(404, 'Event not found');

function viewerOf(user) {
  return { user, universityId: user.university };
}

async function findEventFor(viewer, eventId, purpose = 'view', session = null) {
  // No university chosen, or a badly formed id: nothing can match.
  if (!viewer?.universityId || !mongoose.isValidObjectId(eventId)) throw notFound();

  const event = await Event.findOne({ _id: eventId, university: viewer.universityId }).session(session);
  if (!event) throw notFound();

  const userId = viewer.user?._id;
  const isOrganizer = Boolean(userId) && event.organizer.equals(userId);

  // A draft doesn't exist for anyone but its organizer.
  if (event.status === 'draft' && !isOrganizer) throw notFound();

  if (purpose === 'manage' && !isOrganizer) {
    throw new AppError(403, 'You can only change your own events');
  }
  if (purpose === 'checkin' && !isOrganizer) {
    const assigned = await Volunteer.exists({ event: event._id, user: userId });
    if (!assigned) throw new AppError(403, 'You are not a volunteer for this event');
  }
  if (purpose === 'hold' || purpose === 'book') {
    if (event.status === 'cancelled') throw new AppError(409, 'This event was cancelled', { reason: 'cancelled' });
    if (event.status === 'draft') throw new AppError(409, 'This event is not published yet', { reason: 'draft' });
  }
  return event;
}

module.exports = { viewerOf, findEventFor };
