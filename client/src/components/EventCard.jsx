import { CalendarDays, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CATEGORY_TEXT, formatClock, formatDay, formatPrice } from '../format.js';
import EligibilityBadge from './EligibilityBadge.jsx';
import EventCover from './EventCover.jsx';
import UniversityMark from './UniversityMark.jsx';

// The large card used in event lists. The whole card is one link.
export default function EventCard({ event, user, university }) {
  return (
    <Link to={`/events/${event._id}`} className="event-card">
      <EventCover event={event}>
        <div className="cover-corner">
          <span className="badge glass">{CATEGORY_TEXT[event.category] ?? 'Other'}</span>
          <UniversityMark university={university} />
        </div>
      </EventCover>
      <div className="event-card-body">
        {event.community && <span className="community">{event.community.name}</span>}
        <h3>{event.title}</h3>
        <span className="meta">
          <CalendarDays aria-hidden="true" />
          {formatDay(event.startsAt)} · {formatClock(event.startsAt)}
        </span>
        <span className="meta">
          <MapPin aria-hidden="true" />
          {event.venue}
        </span>
        <div className="event-card-foot">
          {event.pricePaise === 0 ? (
            <span className="badge good">Free</span>
          ) : (
            <span className="price">
              {formatPrice(event.pricePaise)}
              <small> / seat</small>
            </span>
          )}
          <EligibilityBadge event={event} user={user} />
        </div>
      </div>
    </Link>
  );
}

// A small card for carousels.
export function EventCardCompact({ event }) {
  return (
    <Link to={`/events/${event._id}`} className="mini-card">
      <EventCover event={event} />
      <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
        <span className="label">{CATEGORY_TEXT[event.category] ?? 'Other'}</span>
        <h3>{event.title}</h3>
        <span className="meta">
          <CalendarDays aria-hidden="true" />
          {formatDay(event.startsAt)} · {formatClock(event.startsAt)}
        </span>
      </div>
    </Link>
  );
}
