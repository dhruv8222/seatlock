import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import SimulatedBanner from '../components/SimulatedBanner.jsx';
import { formatDate, formatPrice, STATUS_TEXT } from '../format.js';

export default function BookingDetail() {
  const { id } = useParams();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/bookings/${id}`)
      .then((data) => setBooking(data.booking))
      .catch((err) => setError(err.message));
  }, [id]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!booking) return <p>Loading...</p>;

  const confirmed = booking.status === 'confirmed';

  return (
    <>
      <h1>{confirmed ? 'Booking confirmed' : `Booking: ${STATUS_TEXT[booking.status]}`}</h1>
      {confirmed && <SimulatedBanner />}
      {booking.event ? (
        <p>
          <strong>{booking.event.title}</strong><br />
          {formatDate(booking.event.startsAt)} · {booking.event.venue}
        </p>
      ) : (
        <p>This event was deleted.</p>
      )}
      <p>Seats: {booking.seatLabels.join(', ')}</p>
      <p>
        {confirmed ? 'Paid (simulated)' : 'Total'}: {formatPrice(booking.amountPaise)}
      </p>
      <p>Booking ID: <code>{booking.id}</code></p>
      {booking.status === 'pending' && <Link to={`/checkout/${booking.id}`}>Go to checkout</Link>}
      <p><Link to="/bookings">All my bookings</Link></p>
    </>
  );
}
