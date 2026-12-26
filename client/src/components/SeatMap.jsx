import { Check, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLiveSeats } from '../useLiveSeats.js';
import ReserveBar from './ReserveBar.jsx';
import SignInSheet from './SignInSheet.jsx';
import { ErrorMessage, Loading } from './StatusMessage.jsx';
import LiveBadge from './LiveBadge.jsx';

// Each status has a colour (components.css), an icon and a text label.
const STATUS = {
  available: { text: 'Available', icon: null },
  mine: { text: 'Selected', icon: Check },
  held: { text: 'Held', icon: null },
  booked: { text: 'Booked', icon: X },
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

// pricePaise is only for the preview total. Checkout uses the server's amount.
export default function SeatMap({ eventId, pricePaise }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [seats, setSeats] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [deleted, setDeleted] = useState(false);
  const [askSignIn, setAskSignIn] = useState(false);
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
    // Visitors can look, but holding a seat needs an account.
    if (!user) {
      setAskSignIn(true);
      return;
    }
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
      const bookingId = data.booking.id;
      // Free: nothing to pay, so confirm it now and open the ticket. If that
      // fails (e.g. a hold just ran out), the checkout page explains why.
      if (data.booking.amountPaise === 0) {
        try {
          await api(`/bookings/${bookingId}/reserve`, { method: 'POST' });
          navigate(`/bookings/${bookingId}`);
        } catch (err) {
          navigate(`/checkout/${bookingId}`, { state: { message: err.message } });
        }
        return;
      }
      navigate(`/checkout/${bookingId}`);
    } catch (err) {
      setMessage(err.message);
      await loadSeats();
      setBusy(false);
    }
  }

  if (deleted) {
    return (
      <section className="card seatmap">
        <ErrorMessage>
          This event was deleted, so its seats can no longer be booked. <Link to="/events">Browse events</Link>
        </ErrorMessage>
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
  // The longest row. On phones the seats shrink to fit this many (components.css).
  const columns = Math.max(...rows.map((row) => seats.filter((seat) => seat.row === row).length));

  return (
    <>
      <section className="card seatmap" aria-labelledby="seats-heading">
        <div className="seatmap-head">
          <div style={{ display: 'grid', gap: 4 }}>
            <h2 id="seats-heading">Choose your seats</h2>
            <p className="muted">
              {user
                ? 'Tap a seat to hold it for 5 minutes. Tap it again to release it.'
                : 'Browse freely. Sign in to reserve seats.'}
            </p>
          </div>
          <LiveBadge status={live} />
        </div>

        <ul className="legend" aria-label="Seat key">
          {Object.entries(STATUS).map(([key, { text, icon: Icon }]) => (
            <li key={key}>
              <span className={`seat ${key}`} aria-hidden="true">{Icon && <Icon />}</span>
              {text}
            </li>
          ))}
        </ul>

        {columns > 10 && <p className="scroll-hint">Scroll sideways to see every seat.</p>}
        <div className="seat-scroll">
          <div className="seat-plan" style={{ '--columns': columns }}>
            <div className="stage" aria-hidden="true">Stage</div>
            {rows.map((row) => (
              <div key={row} className="seat-row">
                <span className="row-name" aria-hidden="true">{row}</span>
                {seats.filter((seat) => seat.row === row).map((seat) => {
                  const status = statusOf(seat);
                  const Icon = STATUS[status].icon;
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      className={`seat ${status}`}
                      aria-label={`Seat ${seat.label}, ${STATUS[status].text}`}
                      aria-pressed={status === 'mine'}
                      title={`${seat.label}: ${STATUS[status].text}`}
                      disabled={busy || status === 'held' || status === 'booked'}
                      onClick={() => handleClick(seat)}
                    >
                      {Icon ? <Icon aria-hidden="true" /> : seat.number}
                    </button>
                  );
                })}
                <span className="row-name" aria-hidden="true">{row}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <ReserveBar
        seats={myHolds}
        msLeft={nextExpiry ? nextExpiry - now : 0}
        totalPaise={pricePaise * myHolds.length}
        free={pricePaise === 0}
        busy={busy}
        onReserve={handleCheckout}
        message={message}
        onDismiss={() => setMessage('')}
      />
      <SignInSheet open={askSignIn} onClose={() => setAskSignIn(false)} next={`/events/${eventId}`} />
    </>
  );
}
