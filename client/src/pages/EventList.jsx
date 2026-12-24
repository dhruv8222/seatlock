import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { formatDate, formatPrice } from '../format.js';

function DateTag({ isoDate }) {
  const date = new Date(isoDate);
  return (
    <div className="date-tag" aria-hidden="true">
      <span className="day">{date.getDate()}</span>
      <span className="month">{date.toLocaleString('en-IN', { month: 'short' })}</span>
    </div>
  );
}

export default function EventList() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/events')
      .then((data) => setEvents(data.events))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <>
      <div className="page-header">
        <h1>Upcoming events</h1>
        <p>Pick an event, choose your seats and book in a few taps.</p>
      </div>

      <ErrorMessage>{error}</ErrorMessage>
      {!events && !error && <Loading label="Loading events..." />}

      {events?.length === 0 && (
        <EmptyState icon="🎟" title="No upcoming events yet">
          Check back soon. New events appear here as soon as organizers publish them.
        </EmptyState>
      )}

      {events?.length > 0 && (
        <ul className="event-grid">
          {events.map((event) => (
            <li key={event._id}>
              <article className="card event-card">
                <div className="event-card-top">
                  <DateTag isoDate={event.startsAt} />
                  <div>
                    <h2>{event.title}</h2>
                    <p className="event-meta">{formatDate(event.startsAt)}</p>
                    <p className="event-meta">{event.venue}</p>
                  </div>
                </div>
                <div className="event-card-bottom">
                  <span className="price">
                    {formatPrice(event.pricePaise)} {event.pricePaise > 0 && <small>/ seat</small>}
                  </span>
                  <Link
                    to={`/events/${event._id}`}
                    className="btn btn-primary btn-sm"
                    aria-label={`Book seats for ${event.title}`}
                  >
                    Book seats
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
