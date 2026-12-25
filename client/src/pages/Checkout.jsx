import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import PaymentModeBanner from '../components/PaymentModeBanner.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import Ticket from '../components/Ticket.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatPrice, formatTimeLeft, STATUS_TEXT } from '../format.js';
import { loadRazorpay, usePaymentConfig } from '../payments.js';

export default function Checkout() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { config, error: configError } = usePaymentConfig();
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
        theme: { color: '#4f46e5' },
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
          <PaymentModeBanner />
          <h2 id="pay-heading">Payment</h2>

          <div className="pay-total">
            <span>Total</span>
            <strong>{formatPrice(booking.amountPaise)}</strong>
          </div>

          <ErrorMessage>{message || configError}</ErrorMessage>

          {isPending ? (
            <>
              <div className="timer">
                <span>Seats held for</span>
                <span className="countdown">{formatTimeLeft(booking.expiresAt - now)}</span>
              </div>
              {config?.provider === 'razorpay' && (
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-block"
                  disabled={paying}
                  onClick={payWithRazorpay}
                >
                  {paying ? 'Waiting for payment...' : `Pay ${formatPrice(booking.amountPaise)}`}
                </button>
              )}
              {config?.provider === 'simulated' && (
                <>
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
              )}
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
