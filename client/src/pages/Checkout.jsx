import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import SimulatedBanner from '../components/SimulatedBanner.jsx';
import { formatDate, formatPrice, formatTimeLeft, STATUS_TEXT } from '../format.js';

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

  if (!booking) return <p className="error" role="alert">{message || 'Loading...'}</p>;

  return (
    <>
      <h1>Checkout</h1>
      <SimulatedBanner />
      {booking.event ? (
        <p>
          <strong>{booking.event.title}</strong><br />
          {formatDate(booking.event.startsAt)} · {booking.event.venue}
        </p>
      ) : (
        <p>This event was deleted.</p>
      )}
      <p>Seats: {booking.seatLabels.join(', ')}</p>
      <p className="total">Total: {formatPrice(booking.amountPaise)}</p>

      <p className="error" role="alert">{message}</p>

      {isPending ? (
        <>
          <p>Your seats are held for <strong>{formatTimeLeft(booking.expiresAt - now)}</strong>.</p>
          <div className="actions">
            <button type="button" disabled={paying} onClick={() => pay('success')}>
              {paying ? 'Paying...' : `Pay ${formatPrice(booking.amountPaise)} (simulated)`}
            </button>
            <button type="button" className="danger" disabled={paying} onClick={() => pay('failure')}>
              Simulate failed payment
            </button>
          </div>
        </>
      ) : (
        <p>
          Status: <strong>{STATUS_TEXT[booking.status]}</strong>. Nothing was booked.{' '}
          {booking.event && <Link to={`/events/${booking.event.id}`}>Choose seats again</Link>}
        </p>
      )}
    </>
  );
}
