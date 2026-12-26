import { formatDate, formatPrice, formatTicketCode, formatTime } from '../format.js';
import TicketQr from './TicketQr.jsx';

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
            <dt>{paid ? 'Paid' : 'Total'}</dt>
            <dd className="ticket-amount">{formatPrice(booking.amountPaise)}</dd>
          </div>
        </dl>

        {paid && booking.ticketCode && (
          <div className="ticket-entry">
            {booking.checkedInAt ? (
              <p className="checked-in-stamp" role="status">
                <span aria-hidden="true">✓</span> Checked in at {formatTime(booking.checkedInAt)}
              </p>
            ) : (
              <p className="ticket-entry-hint">Show this QR code at the entrance.</p>
            )}
            <TicketQr code={booking.ticketCode} />
            <p className="ticket-code">
              <span className="ticket-code-label">Ticket code</span>
              <code>{formatTicketCode(booking.ticketCode)}</code>
            </p>
          </div>
        )}
      </div>
    </article>
  );
}
