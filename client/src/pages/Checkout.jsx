import { CircleX, CreditCard, ShieldCheck, Ticket, Timer } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Facts } from '../components/LabeledValue.jsx';
import PaymentModeBanner from '../components/PaymentModeBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatClock, formatDay, formatPrice, formatTimeLeft } from '../format.js';
import { loadRazorpay, usePaymentConfig } from '../payments.js';

export default function Checkout() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { config, error: configError } = usePaymentConfig();
  const [booking, setBooking] = useState(null);
  // The seat map sends us here with a message when a free reserve failed.
  const [message, setMessage] = useState(useLocation().state?.message ?? '');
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

  // After a failed step: show why, and reload in case the booking changed.
  async function stopPaying(err) {
    setMessage(err.message);
    await loadBooking();
    setPaying(false);
  }

  async function payWithRazorpay() {
    setPaying(true);
    setMessage('');
    try {
      // The server creates (or reuses) the order with the saved amount.
      const order = await api(`/bookings/${id}/razorpay-order`, { method: 'POST' });
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'SeatLock',
        description: `${booking.event?.title ?? 'Event'}: ${booking.seatLabels.join(', ')}`,
        prefill: { name: user?.name, email: user?.email },
        theme: { color: '#0b1f17' },
        // Razorpay calls this after a successful payment. The server checks
        // the signature before it books anything.
        handler: async (response) => {
          try {
            await api(`/bookings/${id}/razorpay-verify`, { method: 'POST', body: response });
            navigate(`/bookings/${id}`);
          } catch (err) {
            await stopPaying(err);
          }
        },
        modal: { ondismiss: () => setPaying(false) },
      });
      // Razorpay keeps its window open so the user can try again.
      checkout.on('payment.failed', (response) => {
        setMessage(response.error?.description || 'The payment failed. You can try again.');
      });
      checkout.open();
    } catch (err) {
      await stopPaying(err);
    }
  }

  // Free: no payment. The server confirms with the same all-or-nothing step.
  async function reserve() {
    setPaying(true);
    setMessage('');
    try {
      await api(`/bookings/${id}/reserve`, { method: 'POST' });
      navigate(`/bookings/${id}`);
    } catch (err) {
      await stopPaying(err);
    }
  }

  async function pay(outcome) {
    setPaying(true);
    setMessage('');
    try {
      await api(`/bookings/${id}/pay`, { method: 'POST', body: { outcome } });
      navigate(`/bookings/${id}`);
    } catch (err) {
      await stopPaying(err); // the booking may have expired or been cancelled
    }
  }

  if (!booking) {
    if (!message) return <Loading label="Loading your booking..." />;
    return (
      <div className="page narrow">
        <EmptyState
          icon={CircleX}
          title="We couldn't open this booking"
          action={<Link to="/bookings" className="btn btn-primary">My tickets</Link>}
        >
          {message}
        </EmptyState>
      </div>
    );
  }

  const count = booking.seatLabels.length;
  const msLeft = booking.expiresAt - now;
  const free = booking.amountPaise === 0;

  return (
    <div className="page narrow checkout">
      <header style={{ display: 'grid', gap: 6 }}>
        <span className="label">Checkout</span>
        <h1>{free ? 'Review and reserve' : 'Review and pay'}</h1>
      </header>

      <section className="card summary" aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="visually-hidden">Order summary</h2>
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="label">Event</span>
          <p className="summary-title">{booking.event?.title ?? 'Deleted event'}</p>
        </div>
        <Facts
          items={[
            ['Date', booking.event && formatDay(booking.event.startsAt)],
            ['Time', booking.event && formatClock(booking.event.startsAt)],
            ['Venue', booking.event?.venue, true],
            [count === 1 ? 'Seat' : 'Seats', booking.seatLabels.join(', '), true],
          ]}
        />
        <div className="summary-lines">
          <div><span>{count} × {count === 1 ? 'seat' : 'seats'}</span><span>{formatPrice(booking.amountPaise)}</span></div>
          <div className="summary-total"><span>Total</span><strong>{formatPrice(booking.amountPaise)}</strong></div>
        </div>
      </section>

      <section className="card pay-panel" aria-labelledby="pay-heading">
        <div className="pay-head">
          <h2 id="pay-heading">
            {free ? <><Ticket size={22} aria-hidden="true" /> Reservation</> : <><CreditCard size={22} aria-hidden="true" /> Payment</>}
          </h2>
          {isPending ? (
            <span className={`countdown-pill light ${msLeft < 60_000 ? 'urgent' : ''}`}>
              <Timer aria-hidden="true" />
              <span className="visually-hidden">Seats held for </span>
              <span className="countdown">{formatTimeLeft(msLeft)}</span>
            </span>
          ) : (
            <StatusBadge status={booking.status} />
          )}
        </div>
        {!free && <PaymentModeBanner />}
        <ErrorMessage>{message || (!free && configError)}</ErrorMessage>

        {isPending && free && (
          <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
            <button type="button" className="btn btn-primary btn-lg btn-block" disabled={paying} onClick={reserve}>
              {paying ? 'Reserving...' : `Reserve ${count === 1 ? 'seat' : 'seats'}`}
            </button>
            <p className="muted secure-note"><ShieldCheck size={16} aria-hidden="true" /> This event is free. Your seats are booked when you reserve them.</p>
          </div>
        )}
        {isPending && !free ? (
          <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
            {config?.provider === 'razorpay' && (
              <button type="button" className="btn btn-primary btn-lg btn-block" disabled={paying} onClick={payWithRazorpay}>
                {paying ? 'Waiting for payment...' : `Pay ${formatPrice(booking.amountPaise)}`}
              </button>
            )}
            {config?.provider === 'simulated' && (
              <>
                <button type="button" className="btn btn-primary btn-lg btn-block" disabled={paying} onClick={() => pay('success')}>
                  {paying ? 'Paying...' : `Pay ${formatPrice(booking.amountPaise)} (simulated)`}
                </button>
                <button type="button" className="btn btn-danger btn-block" disabled={paying} onClick={() => pay('failure')}>
                  Simulate failed payment
                </button>
              </>
            )}
            <p className="muted secure-note"><ShieldCheck size={16} aria-hidden="true" /> Your seats are booked only after the payment is verified.</p>
          </div>
        ) : !isPending && (
          <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
            <p>Nothing was booked.</p>
            {booking.event && (
              <Link to={`/events/${booking.event.id}`} className="btn btn-primary btn-lg btn-block">Choose seats again</Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
