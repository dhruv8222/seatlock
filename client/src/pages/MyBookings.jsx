import { Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { TicketRow } from '../components/TicketCard.jsx';

// "Upcoming": confirmed or awaiting payment, for an event still ahead.
// Everything else (past, expired, deleted or cancelled event) is under "Past".
function isUpcoming(booking, now) {
  return (
    (booking.status === 'confirmed' || booking.status === 'pending') &&
    booking.event &&
    booking.event.status !== 'cancelled' &&
    new Date(booking.event.startsAt) > now
  );
}

export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/bookings/mine')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message));
  }, []);

  const now = new Date();
  const upcoming = (bookings ?? []).filter((b) => isUpcoming(b, now));
  const past = (bookings ?? []).filter((b) => !isUpcoming(b, now));

  return (
    <div className="page narrow" style={{ display: 'grid', gap: 'var(--s-8)' }}>
      <header style={{ display: 'grid', gap: 6 }}>
        <span className="label">Your tickets</span>
        <h1>Tickets</h1>
      </header>

      <ErrorMessage>{error}</ErrorMessage>
      {!bookings && !error && <Loading label="Loading your tickets..." />}

      {bookings?.length === 0 && (
        <EmptyState
          icon={Ticket}
          title="No tickets yet"
          action={<Link to="/events" className="btn btn-primary">Browse events</Link>}
        >
          When you book seats, your tickets will appear here.
        </EmptyState>
      )}

      {upcoming.length > 0 && (
        <section className="ticket-list" aria-labelledby="upcoming-heading">
          <h2 id="upcoming-heading">Upcoming</h2>
          <ul>
            {upcoming.map((booking) => <li key={booking.id}><TicketRow booking={booking} /></li>)}
          </ul>
        </section>
      )}
      {past.length > 0 && (
        <section className="ticket-list" aria-labelledby="past-heading">
          <h2 id="past-heading">Past and inactive</h2>
          <ul>
            {past.map((booking) => <li key={booking.id}><TicketRow booking={booking} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
