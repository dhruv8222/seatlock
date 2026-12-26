const mongoose = require('mongoose');
const universityScoped = require('./plugins/universityScoped');

const { ObjectId } = mongoose.Schema.Types;

const CATEGORIES = [
  'convocation', 'summit_conference', 'guest_lecture', 'workshop', 'seminar', 'meeting',
  'cultural', 'social', 'music_night', 'fest', 'sports', 'hackathon', 'club_event',
  'orientation', 'other',
];
const OPEN_TO = ['all', 'students', 'faculty_staff'];
const STATUSES = ['draft', 'published', 'cancelled'];

const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    venue: { type: String, required: true, trim: true },
    startsAt: { type: Date, required: true, index: true },
    // Whole paise, so we never do money maths with decimals.
    pricePaise: { type: Number, required: true, min: 0 },
    // Stage 2 generates the seats from these two numbers.
    rows: { type: Number, required: true, min: 1 },
    seatsPerRow: { type: Number, required: true, min: 1 },
    // Most seats one person may hold or book for this event. 6 is also the
    // most one checkout can take. Free events often use a lower limit.
    maxSeatsPerUser: { type: Number, default: 6, min: 1, max: 6 },
    organizer: { type: ObjectId, ref: 'User', required: true, index: true },

    // ---- Stage 7A ----
    // Always the organizer's university, never taken from the request.
    university: { type: ObjectId, ref: 'University', required: true },
    community: { type: ObjectId, ref: 'Community', required: true },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    // Who may register. Empty schools/years means no limit.
    eligibility: {
      openTo: { type: String, enum: OPEN_TO, default: 'all' },
      schools: [{ type: String, uppercase: true }],
      years: [{ type: Number, min: 1, max: 6 }],
    },
    coverImageUrl: String,
    // Not set: open now / open until the event starts.
    registrationOpensAt: Date,
    registrationClosesAt: Date,
    // Only published events are public. Drafts: only their organizer.
    status: { type: String, enum: STATUSES, default: 'draft' },
  },
  { timestamps: true }
);

// The public event list.
eventSchema.index({ university: 1, status: 1, startsAt: 1 });

// Every query must name a university (see the plugin).
eventSchema.plugin(universityScoped);

module.exports = mongoose.model('Event', eventSchema);
Object.assign(module.exports, { CATEGORIES, OPEN_TO, STATUSES });
