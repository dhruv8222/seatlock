import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { EVENT_STATUS_TEXT, formatDate } from '../format.js';

// An organizer's own events, drafts and cancelled ones included.
export default function MyEvents() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/events/mine')
      .then((data) => setEvents(data.events))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!events) return <Loading label="Loading your events..." />;

  return (
    <>
      <div className="page-header">
        <h1>My events</h1>
        <p>Drafts are visible only to you until you publish them.</p>
      </div>
      {events.length === 0 ? (
        <EmptyState
          title="No events yet"
          action={<Link to="/events/new" className="btn btn-primary">Create event</Link>}
        />
      ) : (
        <ul className="card list">
          {events.map((event) => (
            <li key={event._id} className="list-row">
              <Link to={`/events/${event._id}`}>{event.title}</Link>
              <span className="muted">{formatDate(event.startsAt)}</span>
              <span className={`badge ${event.status}`}>{EVENT_STATUS_TEXT[event.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
