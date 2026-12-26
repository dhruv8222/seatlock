const User = require('../models/User');
const Volunteer = require('../models/Volunteer');
const { viewerOf, findEventFor } = require('./eventAccess');
const { AppError } = require('../middlewares/errorHandler');

const MAX_VOLUNTEERS = 50;

function toVolunteerView(user) {
  return { id: user._id, name: user.name, email: user.email };
}

// Every function first checks the event belongs to this organizer (403 if not).

// The event's own organizer, in their university (404 / 403 otherwise).
const findManagedEvent = (eventId, organizer) => findEventFor(viewerOf(organizer), eventId, 'manage');

async function listVolunteers(eventId, organizer) {
  await findManagedEvent(eventId, organizer);
  const rows = await Volunteer.find({ event: eventId }).sort({ createdAt: 1 }).populate('user', 'name email');
  return rows.filter((row) => row.user).map((row) => toVolunteerView(row.user));
}

async function addVolunteer(eventId, email, organizer) {
  const event = await findManagedEvent(eventId, organizer);

  // Only people in the event's university. Someone from another university
  // gets the same answer as an unknown email.
  const user = await User.findOne({ email, university: event.university });
  if (!user) throw new AppError(404, 'No account uses this email. Ask them to sign up first.');
  if (user.role === 'organizer') throw new AppError(409, "Organizers can't be volunteers.");
  if ((await Volunteer.countDocuments({ event: eventId })) >= MAX_VOLUNTEERS) {
    throw new AppError(409, `An event can have at most ${MAX_VOLUNTEERS} volunteers.`);
  }

  // A plain user becomes a volunteer. The filter means we never demote an
  // organizer who was promoted a moment ago.
  if (user.role === 'user') {
    await User.updateOne({ _id: user._id, role: 'user' }, { role: 'volunteer' });
  }
  try {
    await Volunteer.create({ event: eventId, user: user._id, addedBy: organizer._id });
  } catch (err) {
    if (err.code === 11000) throw new AppError(409, 'They are already a volunteer for this event.');
    throw err;
  }
  return toVolunteerView(user);
}

async function removeVolunteer(eventId, userId, organizer) {
  await findManagedEvent(eventId, organizer);

  const result = await Volunteer.deleteOne({ event: eventId, user: userId });
  if (result.deletedCount === 0) throw new AppError(404, 'They are not a volunteer for this event.');

  // Not volunteering anywhere now: back to a plain user. The role only
  // decides whether the Check-in link shows; permission comes from the
  // Volunteer rows, so this can't give or keep access by mistake.
  if (!(await Volunteer.exists({ user: userId }))) {
    await User.updateOne({ _id: userId, role: 'volunteer' }, { role: 'user' });
  }
}

module.exports = { listVolunteers, addVolunteer, removeVolunteer };
