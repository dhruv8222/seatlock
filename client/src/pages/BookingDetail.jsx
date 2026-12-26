import { CircleCheck, CircleX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import PaymentModeBanner from '../components/PaymentModeBanner.jsx';
import { EmptyState, Loading } from '../components/StatusMessage.jsx';
import TicketCard from '../components/TicketCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { viewerUniversity } from '../universityChoice.js';

export default function BookingDetail() {
  const { id } = useParams();
  const { user } = useAuth();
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
      <div className="page narrow">
        <EmptyState
          icon={CircleX}
          title="We couldn't open this booking"
          action={<Link to="/bookings" className="btn btn-primary">My tickets</Link>}
        >
          {error}
        </EmptyState>
      </div>
    );
  }
  if (!booking) return <Loading label="Loading your ticket..." />;

  const confirmed = booking.status === 'confirmed';

  return (
    <div className="page narrow ticket-page">
      {confirmed && (
        <header className="ticket-head" role="status">
          <span className="state-icon" aria-hidden="true"><CircleCheck /></span>
          <h1>{booking.checkedInAt ? "You're checked in" : "You're booked!"}</h1>
          <p className="muted">
            {booking.checkedInAt ? 'Enjoy the event!' : 'Show the QR code at the entrance. This page updates when it is scanned.'}
          </p>
        </header>
      )}
      {!confirmed && (
        <header style={{ display: 'grid', gap: 6 }}>
          <span className="label">Booking</span>
          <h1>Your booking</h1>
        </header>
      )}

      {confirmed && <PaymentModeBanner />}
      <TicketCard booking={booking} holderName={user?.name} university={viewerUniversity(user)} />

      <div className="button-row" style={{ justifyContent: 'center' }}>
        {booking.status === 'pending' && (
          <Link to={`/checkout/${booking.id}`} className="btn btn-primary">Go to checkout</Link>
        )}
        <Link to="/bookings" className="btn btn-secondary">All tickets</Link>
        <Link to="/events" className="btn btn-ghost">Browse events</Link>
      </div>
    </div>
  );
}
