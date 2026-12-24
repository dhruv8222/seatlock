import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { formatDate, formatPrice, STATUS_TEXT } from '../format.js';

export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/bookings/mine')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="narrow">
      <div className="page-header">
        <h1>My bookings</h1>
        <p>Your tickets, newest first.</p>
      </div>

      <ErrorMessage>{error}</ErrorMessage>
      {!bookings && !error && <Loading label="Loading your bookings..." />}

      {bookings?.length === 0 && (
        <EmptyState
          icon="🎟"
          title="No bookings yet"
          action={<Link to="/" className="btn btn-primary">Browse events</Link>}
        >
          When you book seats, your tickets will appear here.
        </EmptyState>
      )}

      {bookings?.length > 0 && (
        <ul className="booking-list">
          {bookings.map((booking) => {
            const pending = booking.status === 'pending';
            return (
              <li key={booking.id} className="card booking-card">
                <div>
                  <h2>{booking.event?.title ?? 'Deleted event'}</h2>
                  {booking.event && <p className="event-meta">{formatDate(booking.event.startsAt)}</p>}
                  <p className="event-meta">
                    Seats {booking.seatLabels.join(', ')} · {formatPrice(booking.amountPaise)}
                  </p>
                </div>
                <div className="booking-card-side">
                  <span className={`badge ${booking.status}`}>{STATUS_TEXT[booking.status]}</span>
                  <Link
                    to={pending ? `/checkout/${booking.id}` : `/bookings/${booking.id}`}
                    className={`btn btn-sm ${pending ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    {pending ? 'Complete payment' : 'View ticket'}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
