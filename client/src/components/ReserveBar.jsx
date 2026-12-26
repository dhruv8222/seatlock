import { Timer } from 'lucide-react';
import { formatPrice, formatTimeLeft } from '../format.js';
import { ErrorMessage } from './StatusMessage.jsx';

// Sticky bar under the seat map: my seats, time left, total, and the next
// step: "Reserve" books a free event at once, paid events go to payment.
export default function ReserveBar({ seats, msLeft, totalPaise, free, busy, onReserve, message, onDismiss }) {
  if (!seats.length && !message) return null;
  const urgent = seats.length > 0 && msLeft < 60_000;
  return (
    <>
      <div className="reserve-spacer" aria-hidden="true" />
      <div className="reserve-bar" role="region" aria-label="Your held seats">
        <div className="reserve-bar-inner on-ink">
          <ErrorMessage onDismiss={onDismiss}>{message}</ErrorMessage>
          {seats.length > 0 && (
            <>
              <div className="reserve-seats">
                <span className="label">{seats.length} {seats.length === 1 ? 'seat' : 'seats'} held</span>
                <strong>{seats.map((seat) => seat.label).join(', ')}</strong>
              </div>
              <span className={`countdown-pill ${urgent ? 'urgent' : ''}`}>
                <Timer aria-hidden="true" />
                <span className="visually-hidden">Hold ends in </span>
                <span className="countdown">{formatTimeLeft(msLeft)}</span>
              </span>
              <div className="reserve-total">
                <span className="label">Total</span>
                <strong>{formatPrice(totalPaise)}</strong>
              </div>
              <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={onReserve}>
                {free ? `Reserve ${seats.length} ${seats.length === 1 ? 'seat' : 'seats'}` : 'Continue to payment'}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
