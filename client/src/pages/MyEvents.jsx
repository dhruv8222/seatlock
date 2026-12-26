import { CalendarDays, CalendarPlus, Eye, MapPin, Pencil, Plus, ScanLine, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import EventCover from '../components/EventCover.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { formatClock, formatDay } from '../format.js';

const FILTERS = [
  ['all', 'All'],
  ['published', 'Published'],
  ['draft', 'Drafts'],
  ['cancelled', 'Cancelled'],
  ['past', 'Past'],
];

const isPast = (event) => new Date(event.startsAt) <= new Date();

// "past" is not a status on the server: an event whose start time has gone.
function matches(event, filter) {
  if (filter === 'all') return true;
  if (filter === 'past') return isPast(event);
  return event.status === filter && !isPast(event);
}

// An organizer's own events, drafts and cancelled ones included.
// No sales numbers yet: the API doesn't return them (stage 7C).
export default function MyEvents() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    api('/events/mine')
      .then((data) => setEvents(data.events))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="page"><ErrorMessage>{error}</ErrorMessage></div>;
  if (!events) return <Loading label="Loading your events..." />;

  const count = (f) => events.filter((e) => matches(e, f)).length;
  const shown = events.filter((e) => matches(e, filter));

  return (
    <div className="page" style={{ display: 'grid', gap: 'var(--s-6)' }}>
      <header className="section-head">
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="label">Organizer</span>
          <h1>My events</h1>
        </div>
        <Link to="/events/new" className="btn btn-primary"><Plus size={18} aria-hidden="true" /> Create event</Link>
      </header>

      <div className="stat-tiles">
        <div className="stat card-dark on-ink"><span className="label">Published</span><strong>{count('published')}</strong></div>
        <div className="stat card"><span className="label">Drafts</span><strong>{count('draft')}</strong></div>
        <div className="stat card"><span className="label">Upcoming seats</span><strong>{events.filter((e) => e.status === 'published' && !isPast(e)).reduce((sum, e) => sum + e.rows * e.seatsPerRow, 0)}</strong></div>
      </div>

      {events.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="No events yet"
          action={<Link to="/events/new" className="btn btn-primary">Create your first event</Link>}
        >
          Drafts stay private until you publish them.
        </EmptyState>
      ) : (
        <>
          <div className="pill-row" role="group" aria-label="Filter events">
            {FILTERS.map(([value, text]) => (
              <button key={value} type="button" className="pill" aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {text} <span className="pill-count">{count(value)}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 && <p className="muted">No events here.</p>}
          <ul className="manage-list">
            {shown.map((event) => (
              <li key={event._id} className="manage-row card">
                <EventCover event={event} className="manage-cover" />
                <div className="manage-main">
                  <div className="button-row">
                    <StatusBadge status={isPast(event) && event.status !== 'cancelled' ? 'past' : event.status} />
                    {event.community && <span className="muted">{event.community.name}</span>}
                  </div>
                  <h2>{event.title}</h2>
                  <div className="manage-meta">
                    <span className="meta"><CalendarDays aria-hidden="true" />{formatDay(event.startsAt)} · {formatClock(event.startsAt)}</span>
                    <span className="meta"><MapPin aria-hidden="true" />{event.venue}</span>
                    <span className="meta"><Users aria-hidden="true" />{event.rows * event.seatsPerRow} seats</span>
                  </div>
                </div>
                <div className="manage-actions">
                  <Link to={`/events/${event._id}`} className="btn btn-secondary btn-sm"><Eye size={16} aria-hidden="true" /> View<span className="visually-hidden"> {event.title}</span></Link>
                  <Link to={`/events/${event._id}/edit`} className="btn btn-secondary btn-sm"><Pencil size={16} aria-hidden="true" /> Edit<span className="visually-hidden"> {event.title}</span></Link>
                  {event.status === 'published' && !isPast(event) && (
                    <Link to="/check-in" className="btn btn-dark btn-sm"><ScanLine size={16} aria-hidden="true" /> Check-in</Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
