import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatTimeLeft } from '../format.js';

// Each status has a colour (index.css), a symbol and a text label.
const STATUS = {
  available: { text: 'Available', symbol: '' },
  mine: { text: 'Held by you', symbol: '✓' },
  held: { text: 'On hold', symbol: '…' },
  booked: { text: 'Booked', symbol: '×' },
};

function statusOf(seat) {
  return seat.heldByMe ? 'mine' : seat.status;
}

export default function SeatMap({ eventId }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [seats, setSeats] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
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
  useEffect(() => {
    loadSeats();
  }, [loadSeats, user?.id]);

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

  if (!seats) return <p>{message || 'Loading seats...'}</p>;
  if (seats.length === 0) return <p>Seats are not available for this event yet.</p>;

  const rows = [...new Set(seats.map((seat) => seat.row))];

  return (
    <section>
      <h2>Seats</h2>
      {user ? (
        <p>Click a seat to hold it for 5 minutes. Click it again to release it.</p>
      ) : (
        <p><Link to="/login">Log in</Link> to hold seats.</p>
      )}

      <ul className="legend">
        {Object.entries(STATUS).map(([key, { text, symbol }]) => (
          <li key={key}><span className={`seat ${key}`}>{symbol}</span> {text}</li>
        ))}
      </ul>

      <p className="error" role="alert">{message}</p>

      <div className="seat-grid">
        {rows.map((row) => (
          <div key={row} className="seat-row">
            <span className="row-name">{row}</span>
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
          </div>
        ))}
      </div>

      {myHolds.length > 0 && (
        <>
          <h3>Your holds</h3>
          <ul>
            {myHolds.map((seat) => (
              <li key={seat.id}>Seat {seat.label}: {formatTimeLeft(seat.expiresAt - now)} left</li>
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={handleCheckout}>
            Checkout ({myHolds.length} {myHolds.length === 1 ? 'seat' : 'seats'})
          </button>
        </>
      )}
    </section>
  );
}
