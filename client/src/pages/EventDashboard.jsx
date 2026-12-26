import { ArrowLeft, CalendarDays, Eye, MapPin, Pencil, ScanLine, Ticket, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import EventCover from '../components/EventCover.jsx';
import LiveBadge from '../components/LiveBadge.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatClock, formatDay, formatPrice, formatRupees, formatTime } from '../format.js';
import { useLiveSeats } from '../useLiveSeats.js';

// After a burst of live messages, refetch once.
const REFRESH_DELAY_MS = 1500;


// One event's sales and check-ins, for its organizer. The numbers come from
// GET /api/events/:id/dashboard (owner only). Live messages in the event's
// room carry no numbers: they only tell this page to fetch again.
export default function EventDashboard() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      setData(await api(`/events/${id}/dashboard`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  // Many messages close together (e.g. 6 holds) cause one refetch.
  const refreshSoon = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      load();
    }, REFRESH_DELAY_MS);
  }, [load]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // onJoined also loads the first time, right after joining the room.
  const live = useLiveSeats(id, user.id, {
    onJoined: load,
    onUpdate: refreshSoon,
    onReset: refreshSoon,
    onActivity: refreshSoon,
    onDeleted: () => navigate('/my-events', { replace: true }),
  });

  // If the live connection is slow, still show the numbers.
  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    if (error) return <div className="page"><ErrorMessage>{error}</ErrorMessage></div>;
    return <Loading label="Loading the dashboard..." />;
  }

  const { event, sales, recentBookings, recentCheckIns } = data;
  const percent = (part) => (sales.total ? (part / sales.total) * 100 : 0);

  return (
    <div className="page dashboard">
      <Link to="/my-events" className="btn btn-ghost btn-sm back-link"><ArrowLeft size={16} aria-hidden="true" /> My events</Link>

      <header className="card dash-head">
        <EventCover event={event} className="dash-cover" />
        <div className="dash-title">
          <div className="button-row">
            <StatusBadge status={new Date(event.startsAt) <= new Date() && event.status !== 'cancelled' ? 'past' : event.status} />
            <LiveBadge status={live} />
          </div>
          <h1>{event.title}</h1>
          <div className="manage-meta">
            <span className="meta"><CalendarDays aria-hidden="true" />{formatDay(event.startsAt)} · {formatClock(event.startsAt)}</span>
            <span className="meta"><MapPin aria-hidden="true" />{event.venue}</span>
            <span className="meta"><Ticket aria-hidden="true" />{formatPrice(event.pricePaise)}{event.pricePaise > 0 && ' a seat'}</span>
          </div>
        </div>
        <div className="manage-actions">
          <Link to={`/events/${event.id}`} className="btn btn-secondary btn-sm"><Eye size={16} aria-hidden="true" /> View</Link>
          <Link to={`/events/${event.id}/edit`} className="btn btn-secondary btn-sm"><Pencil size={16} aria-hidden="true" /> Edit</Link>
          {event.status === 'published' && (
            <Link to="/check-in" className="btn btn-dark btn-sm"><ScanLine size={16} aria-hidden="true" /> Check-in</Link>
          )}
        </div>
      </header>
      {error && <ErrorMessage onDismiss={() => setError('')}>{error}</ErrorMessage>}

      <div className="stat-tiles four">
        <div className="stat card-dark on-ink">
          <span className="label">Seats sold</span>
          <strong>{sales.seatsSold}<small> / {sales.total}</small></strong>
        </div>
        <div className="stat card">
          <span className="label">Revenue</span>
          <strong>{formatRupees(sales.revenuePaise)}</strong>
        </div>
        <div className="stat card">
          <span className="label">Checked in</span>
          <strong>{sales.checkedInPercent}%</strong>
        </div>
        <div className="stat card">
          <span className="label">Available</span>
          <strong>{sales.available}</strong>
        </div>
      </div>

      <div className="dash-grid">
        <section className="card dash-card" aria-labelledby="seats-heading">
          <h2 id="seats-heading">Seats</h2>
          <div className="seat-split" role="img" aria-label={`${sales.booked} booked, ${sales.held} held, ${sales.available} available, of ${sales.total} seats`}>
            <span className="split-booked" style={{ width: `${percent(sales.booked)}%` }} />
            <span className="split-held" style={{ width: `${percent(sales.held)}%` }} />
          </div>
          <dl className="split-legend">
            <div><dt><span className="swatch booked" aria-hidden="true" />Booked</dt><dd>{sales.booked}</dd></div>
            <div><dt><span className="swatch held" aria-hidden="true" />Held now</dt><dd>{sales.held}</dd></div>
            <div><dt><span className="swatch available" aria-hidden="true" />Available</dt><dd>{sales.available}</dd></div>
          </dl>
          <p className="field-hint">A hold lasts 5 minutes. When it runs out, the seat counts as available again.</p>
        </section>

        <section className="card dash-card" aria-labelledby="money-heading">
          <h2 id="money-heading">Money</h2>
          <dl className="money">
            <div>
              <dt>Revenue</dt>
              <dd><strong>{formatRupees(sales.revenuePaise)}</strong><span>{sales.bookings} confirmed {sales.bookings === 1 ? 'booking' : 'bookings'}</span></dd>
            </div>
            <div>
              <dt>Refunded</dt>
              <dd><strong>{formatRupees(sales.refundedPaise)}</strong><span>{sales.refunds} {sales.refunds === 1 ? 'payment' : 'payments'} in total</span></dd>
            </div>
            {sales.refundDuePaise > 0 && (
              <div>
                <dt>Refund in progress</dt>
                <dd><strong>{formatRupees(sales.refundDuePaise)}</strong></dd>
              </div>
            )}
          </dl>
          <p className="field-hint">Revenue counts confirmed bookings only. Refunds are payments that arrived after the seats were released; they were never part of revenue.</p>
        </section>

        <section className="card dash-card" aria-labelledby="checkin-heading">
          <h2 id="checkin-heading">Check-in</h2>
          <div className="progress-row">
            <strong>{sales.checkedInSeats} of {sales.seatsSold}</strong>
            <span className="muted">seats checked in</span>
          </div>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={sales.checkedInPercent} aria-label="Seats checked in">
            <span style={{ width: `${sales.checkedInPercent}%` }} />
          </div>
          <p className="field-hint">{sales.checkedInBookings} of {sales.bookings} tickets scanned. One ticket admits all its seats.</p>
        </section>
      </div>

      <div className="dash-grid two">
        <section className="card dash-card" aria-labelledby="bookings-heading">
          <h2 id="bookings-heading">Recent bookings</h2>
          {recentBookings.length === 0 ? (
            <EmptyState icon={Users} title="No bookings yet" plain>Bookings appear here as soon as someone checks out.</EmptyState>
          ) : (
            <table className="dash-table">
              <thead>
                <tr><th scope="col">Name</th><th scope="col">Seats</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Time</th></tr>
              </thead>
              <tbody>
                {recentBookings.map((b) => (
                  <tr key={b.id}>
                    <th scope="row" data-label="Name">{b.name ?? 'Deleted user'}</th>
                    <td data-label="Seats">{b.seatLabels.join(', ')}</td>
                    <td data-label="Amount">{formatPrice(b.amountPaise)}</td>
                    <td data-label="Status"><StatusBadge status={b.status} /></td>
                    <td data-label="Time">{formatDay(b.createdAt)} · {formatTime(b.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card dash-card" aria-labelledby="checkins-heading">
          <h2 id="checkins-heading">Recent check-ins</h2>
          {recentCheckIns.length === 0 ? (
            <EmptyState icon={ScanLine} title="No check-ins yet" plain>Scanned tickets appear here straight away.</EmptyState>
          ) : (
            <ul className="checkin-list">
              {recentCheckIns.map((c) => (
                <li key={c.id}>
                  <div>
                    <strong>{c.name ?? 'Deleted user'}</strong>
                    <span className="muted">Seats {c.seatLabels.join(', ')}{c.checkedInBy && ` · by ${c.checkedInBy}`}</span>
                  </div>
                  <time dateTime={c.checkedInAt}>{formatTime(c.checkedInAt)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
