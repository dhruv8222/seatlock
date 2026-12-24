import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import SimulatedBanner from '../components/SimulatedBanner.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import Ticket from '../components/Ticket.jsx';
import { formatPrice, formatTimeLeft, STATUS_TEXT } from '../format.js';

export default function Checkout() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [booking, setBooking] = useState(null);
  const [message, setMessage] = useState('');
  const [paying, setPaying] = useState(false);
  const [now, setNow] = useState(Date.now());

  const loadBooking = useCallback(async () => {
    try {
      const data = await api(`/bookings/${id}`);
      if (data.booking.status === 'confirmed') {
        navigate(`/bookings/${id}`, { replace: true });
        return;
      }
      const loadedAt = Date.now();
      setNow(loadedAt);
      setBooking({ ...data.booking, expiresAt: loadedAt + (data.booking.expiresInMs ?? 0) });
    } catch (err) {
      setMessage(err.message);
    }
  }, [id, navigate]);

  useEffect(() => {
    loadBooking();
  }, [loadBooking]);

  // Countdown. When it reaches zero, ask the server for the new status.
  const isPending = booking?.status === 'pending';
  useEffect(() => {
    if (!isPending) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= booking.expiresAt) loadBooking();
    }, 1000);
    return () => clearInterval(timer);
  }, [isPending, booking?.expiresAt, loadBooking]);

  async function pay(outcome) {
    setPaying(true);
    setMessage('');
    try {
      await api(`/bookings/${id}/pay`, { method: 'POST', body: { outcome } });
      navigate(`/bookings/${id}`);
    } catch (err) {
      setMessage(err.message);
      await loadBooking(); // the booking may have expired or been cancelled
      setPaying(false);
    }
  }

  if (!booking) {
    if (!message) return <Loading label="Loading your booking..." />;
    return (
      <EmptyState
        icon="?"
        title="We couldn't open this booking"
        action={<Link to="/bookings" className="btn btn-primary">My bookings</Link>}
      >
        {message}
      </EmptyState>
    );
  }

  return (
    <>
      <div className="page-header">
        <h1>Checkout</h1>
        <p>Check your ticket, then complete the payment before your hold ends.</p>
      </div>

      <div className="checkout-layout">
        <Ticket booking={booking} />

        <aside className="card pay-panel" aria-labelledby="pay-heading">
          <SimulatedBanner />
          <h2 id="pay-heading">Payment</h2>

          <div className="pay-total">
            <span>Total</span>
            <strong>{formatPrice(booking.amountPaise)}</strong>
          </div>

          <ErrorMessage>{message}</ErrorMessage>

          {isPending ? (
            <>
              <div className="timer">
                <span>Seats held for</span>
                <span className="countdown">{formatTimeLeft(booking.expiresAt - now)}</span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                disabled={paying}
                onClick={() => pay('success')}
              >
                {paying ? 'Paying...' : `Pay ${formatPrice(booking.amountPaise)} (simulated)`}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-block"
                disabled={paying}
                onClick={() => pay('failure')}
              >
                Simulate failed payment
              </button>
            </>
          ) : (
            <>
              <p>
                Status: <span className={`badge ${booking.status}`}>{STATUS_TEXT[booking.status]}</span>
              </p>
              <p>Nothing was booked.</p>
              {booking.event && (
                <Link to={`/events/${booking.event.id}`} className="btn btn-primary btn-block">
                  Choose seats again
                </Link>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}
