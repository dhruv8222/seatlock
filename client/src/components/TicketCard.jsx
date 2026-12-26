import { CalendarDays, CircleCheck, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatClock, formatDay, formatPrice, formatTicketCode, formatTime } from '../format.js';
import EventCover from './EventCover.jsx';
import { Facts } from './LabeledValue.jsx';
import StatusBadge from './StatusBadge.jsx';
import TicketQr from './TicketQr.jsx';
import UniversityMark from './UniversityMark.jsx';
import { Logo } from './AppShell.jsx';

// The full ticket: a white card with side notches and the QR at the bottom.
// The booking reference is the ticket code (the booking id stays private).
export default function TicketCard({ booking, holderName, university }) {
  const eventCancelled = booking.event?.status === 'cancelled';
  // A cancelled event's ticket can't get anyone in, so it has no QR.
  const confirmed = booking.status === 'confirmed' && !eventCancelled;
  const checked = Boolean(booking.checkedInAt);
  const count = booking.seatLabels.length;

  return (
    <article className={`ticket ${checked ? 'checked' : ''}`} aria-label="Ticket">
      {booking.event && <EventCover event={booking.event} className="ticket-cover" />}
      <div className="ticket-top">
        <div className="ticket-brand">
          <Logo />
          <UniversityMark university={university} />
        </div>
        <div style={{ display: 'grid', gap: 6 }}>
          {eventCancelled ? <StatusBadge status="event_cancelled" /> : <span className="label">Admit {count}</span>}
          <h2>{booking.event?.title ?? 'Deleted event'}</h2>
        </div>
        <Facts
          items={[
            ['Name', holderName, true],
            ['Date', booking.event && formatDay(booking.event.startsAt)],
            ['Time', booking.event && formatClock(booking.event.startsAt)],
            ['Venue', booking.event?.venue ?? 'This event was deleted', true],
            [count === 1 ? 'Seat' : 'Seats', booking.seatLabels.join(', ')],
            [confirmed && booking.amountPaise > 0 ? 'Paid' : 'Total', formatPrice(booking.amountPaise)],
          ]}
        />
      </div>

      <div className="ticket-tear" aria-hidden="true" />

      {confirmed && booking.ticketCode ? (
        <div className="ticket-bottom">
          {checked ? (
            <p className="stamp" role="status">
              <CircleCheck size={20} aria-hidden="true" /> Checked in at {formatTime(booking.checkedInAt)}
            </p>
          ) : (
            <p className="muted">Show this QR code at the entrance.</p>
          )}
          <TicketQr code={booking.ticketCode} />
          <p className="ticket-code">
            <span className="label">Booking reference</span>
            <code>{formatTicketCode(booking.ticketCode)}</code>
          </p>
        </div>
      ) : (
        <div className="ticket-status">
          {eventCancelled ? (
            <p className="muted">The organizer cancelled this event.</p>
          ) : (
            <>
              <StatusBadge status={booking.status === 'pending' && booking.amountPaise === 0 ? 'pending_free' : booking.status} />
              {booking.cancelledAt && <p className="muted">You cancelled this booking, so its seats went back on sale.</p>}
            </>
          )}
        </div>
      )}
    </article>
  );
}

// A compact ticket for lists and carousels. `dark` for the home carousel.
export function TicketRow({ booking, dark = false }) {
  const eventCancelled = booking.event?.status === 'cancelled';
  const pending = booking.status === 'pending' && !eventCancelled;
  const free = booking.amountPaise === 0;
  const status = eventCancelled ? 'event_cancelled'
    : booking.checkedInAt ? 'checked_in'
    : pending && free ? 'pending_free'
    : booking.status;
  return (
    <Link to={pending ? `/checkout/${booking.id}` : `/bookings/${booking.id}`} className={`ticket-row ${dark ? 'dark' : ''}`}>
      {booking.event && <EventCover event={booking.event} className="ticket-row-cover" />}
      <div className="ticket-row-main">
        <StatusBadge status={status} />
        <h3>{booking.event?.title ?? 'Deleted event'}</h3>
        {booking.event && (
          <>
            <span className="meta"><CalendarDays aria-hidden="true" />{formatDay(booking.event.startsAt)} · {formatClock(booking.event.startsAt)}</span>
            <span className="meta"><MapPin aria-hidden="true" />{booking.event.venue}</span>
          </>
        )}
      </div>
      <div className="ticket-row-stub">
        <span>{booking.seatLabels.length === 1 ? 'Seat' : 'Seats'}</span>
        <strong>{booking.seatLabels.join(', ')}</strong>
        <span>{pending ? (free ? 'Reserve now' : 'Pay now') : formatPrice(booking.amountPaise)}</span>
      </div>
    </Link>
  );
}
