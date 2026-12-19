import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { formatDate, formatPrice } from '../format.js';

export default function EventList() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/events')
      .then((data) => setEvents(data.events))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!events) return <p>Loading...</p>;

  return (
    <>
      <h1>Upcoming events</h1>
      {events.length === 0 && <p>No upcoming events yet.</p>}
      <ul className="event-list">
        {events.map((event) => (
          <li key={event._id}>
            <h2><Link to={`/events/${event._id}`}>{event.title}</Link></h2>
            <p>{formatDate(event.startsAt)} · {event.venue} · {formatPrice(event.pricePaise)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
