import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatPrice, formatTimeLeft } from '../format.js';
import { useLiveSeats } from '../useLiveSeats.js';
import { ErrorMessage, Loading } from './StatusMessage.jsx';

// Each status has a colour (index.css), a symbol and a text label.
const STATUS = {
  available: { text: 'Available', symbol: '' },
  mine: { text: 'Held by you', symbol: '✓' },
  held: { text: 'On hold', symbol: '⋯' },
  booked: { text: 'Booked', symbol: '✕' },
};

function statusOf(seat) {
  return seat.heldByMe ? 'mine' : seat.status;
}

// Applies a live update. Messages never say who holds a seat, so "held by
// me" is worked out here: my seat stays mine while it is still held, and
// stops being mine once it is available or booked. Any other held seat is
// someone else's (or mine in another tab, until this tab refetches).
function applyUpdate(seats, updates) {
  const byId = new Map(updates.map((update) => [update.id, update.status]));
  return seats.map((seat) => {
    const status = byId.get(seat.id);
    if (!status) return seat;
    if (seat.heldByMe && status === 'held') return seat;
    return { id: seat.id, label: seat.label, row: seat.row, number: seat.number, status, heldByMe: false };
  });
}

const LIVE_TEXT = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
};

// pricePaise is only for the preview total. Checkout uses the server's amount.
export default function SeatMap({ eventId, pricePaise }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [seats, setSeats] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [deleted, setDeleted] = useState(false);
  const latestLoad = useRef(0);

  const loadSeats = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    try {
      const data = await api(`/events/${eventId}/seats`);
      // Ignore a slow old reply if a newer load has started.
      if (thisLoad !== latestLoad.current) return;
      const loadedAt = Date.now();
      setNow(loadedAt);
      setSeats(
        data.seats.map((seat) =>
          seat.heldByMe ? { ...seat, expiresAt: loadedAt + seat.expiresInMs } : seat
        )
      );
    } catch (err) {
      if (thisLoad === latestLoad.current) setMessage(err.message);
    }
  }, [eventId]);

  // Load again when the user logs in or out, because "held by you" changes.
  // This also makes the map work if the live connection never comes up.
  useEffect(() => {
    loadSeats();
  }, [loadSeats, user?.id]);

  const live = useLiveSeats(eventId, user?.id, {
    onJoined: loadSeats, // after every (re)connect, refetch the full map
    onUpdate: (updates) => setSeats((current) => current && applyUpdate(current, updates)),
    onReset: loadSeats, // the layout changed, so every seat is new
    onDeleted: () => setDeleted(true),
  });

  const myHolds = seats?.filter((seat) => seat.heldByMe) ?? [];
  const nextExpiry = myHolds.length ? Math.min(...myHolds.map((seat) => seat.expiresAt)) : null;

  // Tick every second while I hold seats, and reload when a hold runs out.
  useEffect(() => {
    if (!nextExpiry) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= nextExpiry) {
        setMessage('A hold expired, so that seat was released.');
        loadSeats();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [nextExpiry, loadSeats]);

  async function handleClick(seat) {
    setBusy(true);
    setMessage('');
    try {
      await api(`/events/${eventId}/seats/${seat.id}/hold`, {
        method: seat.heldByMe ? 'DELETE' : 'POST',
      });
    } catch (err) {
      setMessage(err.message); // e.g. "Seat A5 was just taken"
    }
    // Reload after success and failure, so the map shows the truth.
    await loadSeats();
    setBusy(false);
  }

  async function handleCheckout() {
    setBusy(true);
    setMessage('');
    try {
      const data = await api('/bookings/checkout', {
        method: 'POST',
        body: { eventId, seatIds: myHolds.map((seat) => seat.id) },
      });
      navigate(`/checkout/${data.booking.id}`);
    } catch (err) {
      setMessage(err.message);
      await loadSeats();
      setBusy(false);
    }
  }

  if (deleted) {
    return (
      <section className="card seatmap">
        <p className="alert alert-error" role="alert">
          This event was deleted, so its seats can no longer be booked.{' '}
          <Link to="/">Browse events</Link>
        </p>
      </section>
    );
  }

  if (!seats) {
    return (
      <section className="card seatmap">
        {message ? <ErrorMessage>{message}</ErrorMessage> : <Loading label="Loading seats..." />}
      </section>
    );
  }

  if (seats.length === 0) {
    return (
      <section className="card seatmap">
        <p className="muted">Seats are not available for this event yet.</p>
      </section>
    );
  }

  const rows = [...new Set(seats.map((seat) => seat.row))];
  // The longest row. On phones the seats shrink to fit this many (index.css).
  const columns = Math.max(...rows.map((row) => seats.filter((seat) => seat.row === row).length));
  const showBar = myHolds.length > 0 || message;

  return (
    <>
      <section className="card seatmap" aria-labelledby="seats-heading">
        <div className="seatmap-head">
          <div className="seatmap-title">
            <h2 id="seats-heading">Choose your seats</h2>
            <span className={`live-status ${live}`} role="status">
              <span className="live-dot" aria-hidden="true" />
              {LIVE_TEXT[live]}
            </span>
          </div>
          {user ? (
            <p className="muted">Select a seat to hold it for 5 minutes. Select it again to release it.</p>
          ) : (
            <p className="muted"><Link to="/login">Log in</Link> to hold seats.</p>
          )}
        </div>

        <ul className="legend" aria-label="Seat key">
          {Object.entries(STATUS).map(([key, { text, symbol }]) => (
            <li key={key}>
              <span className={`seat ${key}`} aria-hidden="true">{symbol}</span>
              {text}
            </li>
          ))}
        </ul>

        {columns > 12 && (
          <p className="scroll-hint">Scroll sideways to see every seat.</p>
        )}
        <div className="seat-scroll">
          <div className="seat-plan" style={{ '--columns': columns }}>
            <div className="stage" aria-hidden="true">Stage</div>
            {rows.map((row) => (
              <div key={row} className="seat-row">
                <span className="row-name" aria-hidden="true">{row}</span>
                {seats.filter((seat) => seat.row === row).map((seat) => {
                  const status = statusOf(seat);
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      className={`seat ${status}`}
                      aria-label={`Seat ${seat.label}, ${STATUS[status].text}`}
                      title={`${seat.label}: ${STATUS[status].text}`}
                      disabled={!user || busy || status === 'held' || status === 'booked'}
                      onClick={() => handleClick(seat)}
                    >
                      {STATUS[status].symbol || seat.number}
                    </button>
                  );
                })}
                <span className="row-name" aria-hidden="true">{row}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {showBar && (
        <>
          <div className="hold-bar-spacer" />
          <div className="hold-bar" role="region" aria-label="Your held seats">
            <div className="container hold-bar-inner">
              {message && (
                <p className="alert alert-error hold-bar-message" role="alert">
                  <span>{message}</span>
                  <button type="button" onClick={() => setMessage('')}>Dismiss</button>
                </p>
              )}
              {myHolds.length > 0 && (
                <>
                  <div className="hold-summary">
                    <strong>
                      {myHolds.length} {myHolds.length === 1 ? 'seat' : 'seats'}:{' '}
                      {myHolds.map((seat) => seat.label).join(', ')}
                    </strong>
                    <span>
                      {myHolds.length === 1 ? 'Hold ends in' : 'Next hold ends in'}{' '}
                      <span className="countdown">{formatTimeLeft(nextExpiry - now)}</span>
                    </span>
                  </div>
                  <div className="hold-total" aria-label="Total">
                    {formatPrice(pricePaise * myHolds.length)}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={busy}
                    onClick={handleCheckout}
                  >
                    Checkout ({myHolds.length} {myHolds.length === 1 ? 'seat' : 'seats'})
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
