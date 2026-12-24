import { formatDate, formatPrice } from '../format.js';

// A booking drawn as a ticket. Used by the checkout and confirmation pages.
export default function Ticket({ booking }) {
  const paid = booking.status === 'confirmed';
  const count = booking.seatLabels.length;

  return (
    <article className="ticket" aria-label="Ticket">
      <div className="ticket-main">
        <p className="ticket-eyebrow">SeatLock · Admit {count}</p>
        <h2>{booking.event?.title ?? 'Deleted event'}</h2>
        {booking.event ? (
          <p className="muted">
            {formatDate(booking.event.startsAt)}
            <br />
            {booking.event.venue}
          </p>
        ) : (
          <p className="muted">This event was deleted.</p>
        )}
      </div>

      <div className="ticket-stub">
        <dl className="ticket-fields">
          <div>
            <dt>{count === 1 ? 'Seat' : 'Seats'}</dt>
            <dd>{booking.seatLabels.join(', ')}</dd>
          </div>
          <div>
            <dt>{paid ? 'Paid (simulated)' : 'Total'}</dt>
            <dd className="ticket-amount">{formatPrice(booking.amountPaise)}</dd>
          </div>
          {paid && (
            <div className="full">
              <dt>Booking ID</dt>
              <dd><code>{booking.id}</code></dd>
            </div>
          )}
        </dl>
      </div>
    </article>
  );
}
