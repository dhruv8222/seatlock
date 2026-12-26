import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import PaymentModeBanner from '../components/PaymentModeBanner.jsx';
import { EmptyState, Loading } from '../components/StatusMessage.jsx';
import Ticket from '../components/Ticket.jsx';
import { STATUS_TEXT } from '../format.js';

export default function BookingDetail() {
  const { id } = useParams();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/bookings/${id}`)
      .then((data) => setBooking(data.booking))
      .catch((err) => setError(err.message));
  }, [id]);

  // While the ticket waits to be scanned, check every 10 seconds, so the
  // attendee sees "Checked in" without reloading.
  const waitingForScan = booking?.status === 'confirmed' && !booking.checkedInAt;
  useEffect(() => {
    if (!waitingForScan) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      api(`/bookings/${id}`).then((data) => setBooking(data.booking)).catch(() => {});
    }, 10_000);
    return () => clearInterval(timer);
  }, [waitingForScan, id]);

  if (error) {
    return (
      <EmptyState
        icon="?"
        title="We couldn't open this booking"
        action={<Link to="/bookings" className="btn btn-primary">My bookings</Link>}
      >
        {error}
      </EmptyState>
    );
  }
  if (!booking) return <Loading label="Loading your booking..." />;

  const confirmed = booking.status === 'confirmed';

  return (
    <div className="narrow">
      {confirmed ? (
        <div className="success-header">
          <span className="success-icon" aria-hidden="true">✓</span>
          <div>
            <h1>{booking.checkedInAt ? "You're checked in" : "You're booked!"}</h1>
            <p>
              {booking.checkedInAt
                ? 'Enjoy the event!'
                : 'Your seats are confirmed. Show the QR code below at the venue.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="page-header">
          <h1>Booking</h1>
          <p>
            Status: <span className={`badge ${booking.status}`}>{STATUS_TEXT[booking.status]}</span>
          </p>
        </div>
      )}

      {confirmed && <PaymentModeBanner />}
      <Ticket booking={booking} />

      <div className="button-row after-ticket">
        {booking.status === 'pending' && (
          <Link to={`/checkout/${booking.id}`} className="btn btn-primary">Go to checkout</Link>
        )}
        <Link to="/bookings" className="btn btn-secondary">My bookings</Link>
        <Link to="/" className="btn btn-secondary">Browse events</Link>
      </div>
    </div>
  );
}
