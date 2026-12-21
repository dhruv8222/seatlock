import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { formatDate, formatPrice, STATUS_TEXT } from '../format.js';

export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/bookings/mine')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!bookings) return <p>Loading...</p>;

  return (
    <>
      <h1>My bookings</h1>
      {bookings.length === 0 && <p>You have no bookings yet.</p>}
      <ul className="event-list">
        {bookings.map((booking) => (
          <li key={booking.id}>
            <h2>
              <Link to={booking.status === 'pending' ? `/checkout/${booking.id}` : `/bookings/${booking.id}`}>
                {booking.event?.title ?? 'Deleted event'}
              </Link>
            </h2>
            <p>
              {booking.event && `${formatDate(booking.event.startsAt)} · `}
              Seats {booking.seatLabels.join(', ')} · {formatPrice(booking.amountPaise)} ·{' '}
              <span className={`badge ${booking.status}`}>{STATUS_TEXT[booking.status]}</span>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
