import { CircleCheck, CircleX, TicketX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import PaymentModeBanner from '../components/PaymentModeBanner.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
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
  const free = booking.amountPaise === 0;
  // Only free bookings for now: a paid one would need a refund.
  const canCancel =
    confirmed && free && !booking.checkedInAt && booking.event &&
    booking.event.status !== 'cancelled' && new Date(booking.event.startsAt) > new Date();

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

      {confirmed && !free && <PaymentModeBanner />}
      <TicketCard booking={booking} holderName={user?.name} university={viewerUniversity(user)} />

      {canCancel && <CancelBooking booking={booking} onCancelled={setBooking} />}

      <div className="button-row" style={{ justifyContent: 'center' }}>
        {booking.status === 'pending' && (
          <Link to={`/checkout/${booking.id}`} className="btn btn-primary">{free ? 'Reserve seats' : 'Go to checkout'}</Link>
        )}
        <Link to="/bookings" className="btn btn-secondary">All tickets</Link>
        <Link to="/events" className="btn btn-ghost">Browse events</Link>
      </div>
    </div>
  );
}

// A two-step cancel: the first button only asks. "Keep my seats" has focus,
// so pressing Enter by accident keeps the booking.
function CancelBooking({ booking, onCancelled }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = booking.seatLabels.length;

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      const data = await api(`/bookings/${booking.id}/cancel`, { method: 'POST' });
      onCancelled(data.booking);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className="button-row" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn btn-ghost" onClick={() => setAsking(true)}>
          <TicketX size={18} aria-hidden="true" /> Cancel booking
        </button>
      </div>
    );
  }
  return (
    <section className="card cancel-confirm" aria-labelledby="cancel-heading">
      <h2 id="cancel-heading">Cancel this booking?</h2>
      <p className="muted">
        {count === 1 ? 'Seat' : 'Seats'} {booking.seatLabels.join(', ')} will go back to other students straight away,
        and this ticket will stop working.
      </p>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="button-row">
        <button type="button" className="btn btn-danger" disabled={busy} onClick={cancel}>
          {busy ? 'Cancelling...' : 'Cancel booking'}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} autoFocus onClick={() => setAsking(false)}>
          Keep my seats
        </button>
      </div>
    </section>
  );
}
