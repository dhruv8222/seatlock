import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import QrScanner from '../components/QrScanner.jsx';
import { EmptyState, Loading } from '../components/StatusMessage.jsx';
import { formatDate, formatTime } from '../format.js';

const SAME_CODE_IGNORE_MS = 10_000;

// Turns the server's reply into what the volunteer sees.
function describe(body, status) {
  const who = body.attendee && {
    name: body.attendee.name,
    seats: body.seatLabels?.join(', '),
  };
  switch (body.result ?? body.reason) {
    case 'checked_in':
      return { kind: 'ok', icon: '✓', title: 'Checked in', who };
    case 'already_checked_in':
      return { kind: 'bad', icon: '✕', title: `Already checked in at ${formatTime(body.checkedInAt)}`, who };
    case 'wrong_event':
      return {
        kind: 'bad',
        icon: '✕',
        title: 'Wrong event',
        detail: body.otherEvent ? `This ticket is for ${body.otherEvent}.` : 'This ticket is for another event.',
      };
    case 'not_confirmed':
      return { kind: 'bad', icon: '✕', title: 'Not confirmed', detail: `This booking is ${body.status}. Do not let them in.` };
    case 'unknown_code':
      return { kind: 'bad', icon: '✕', title: 'Unknown ticket', detail: 'Check the code and try again.' };
    default:
      // 429, 403, no connection...: not a verdict on the ticket.
      return { kind: 'warn', icon: '!', title: status === 429 ? 'Slow down' : "Couldn't check in", detail: body.message };
  }
}

export default function CheckIn() {
  const [events, setEvents] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [eventId, setEventId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const lastScan = useRef({ code: '', at: 0 });

  useEffect(() => {
    api('/check-in/events')
      .then((data) => {
        setEvents(data.events);
        if (data.events.length) setEventId(data.events[0]._id);
      })
      .catch((err) => setLoadError(err.message));
  }, []);

  async function submit(ticketCode) {
    if (busyRef.current) return; // one request at a time
    busyRef.current = true;
    setBusy(true);
    try {
      const body = await api(`/events/${eventId}/check-in`, { method: 'POST', body: { ticketCode } });
      setResult(describe(body));
      navigator.vibrate?.(100);
    } catch (err) {
      setResult(describe(err.data ?? { message: err.message }, err.status));
      navigator.vibrate?.([100, 60, 100]);
    }
    busyRef.current = false;
    setBusy(false);
  }

  // The camera reports the same QR every frame while it is in view. Ignore
  // a repeat for 10 seconds, or a green result would turn red straight away.
  function handleScan(scanned) {
    const now = Date.now();
    if (scanned === lastScan.current.code && now - lastScan.current.at < SAME_CODE_IGNORE_MS) return;
    lastScan.current = { code: scanned, at: now };
    submit(scanned);
  }

  function handleManual(e) {
    e.preventDefault();
    if (!code.trim()) return;
    submit(code);
    setCode('');
  }

  function scanNext() {
    setResult(null);
    lastScan.current = { code: '', at: 0 };
  }

  if (loadError) return <EmptyState icon="?" title="We couldn't load check-in">{loadError}</EmptyState>;
  if (!events) return <Loading label="Loading your events..." />;
  if (events.length === 0) {
    return (
      <EmptyState
        icon="🎟"
        title="No events to check in"
        action={<Link to="/" className="btn btn-primary">Browse events</Link>}
      >
        Ask an event's organizer to add you as a volunteer.
      </EmptyState>
    );
  }

  return (
    <div className="narrow checkin">
      <div className="page-header">
        <h1>Check-in</h1>
        <p>Scan a ticket's QR code, or type its code.</p>
      </div>

      <section className="card checkin-panel">
        <label className="field">
          <span className="field-label">Event</span>
          <select
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              scanNext();
            }}
          >
            {events.map((event) => (
              <option key={event._id} value={event._id}>
                {event.title} · {formatDate(event.startsAt)}
              </option>
            ))}
          </select>
        </label>

        {result && (
          <div className={`checkin-result ${result.kind}`} role="alert">
            <span className="checkin-icon" aria-hidden="true">{result.icon}</span>
            <div>
              <p className="checkin-title">{result.title}</p>
              {result.who && (
                <p className="checkin-who">
                  <strong>{result.who.name}</strong> · {result.who.seats}
                </p>
              )}
              {result.detail && <p className="checkin-detail">{result.detail}</p>}
            </div>
          </div>
        )}
        {result && (
          <button type="button" className="btn btn-secondary btn-block" onClick={scanNext}>
            Scan next
          </button>
        )}

        {scanning ? (
          <>
            <QrScanner onCode={handleScan} />
            <button type="button" className="btn btn-secondary btn-block" onClick={() => setScanning(false)}>
              Stop camera
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => setScanning(true)}>
            Start camera
          </button>
        )}

        <form className="manual-code" onSubmit={handleManual}>
          <label className="field">
            <span className="field-label">Ticket code</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="K7QM-3XRD-…"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck="false"
              maxLength={40}
            />
          </label>
          <button type="submit" className="btn btn-secondary" disabled={busy}>
            {busy ? 'Checking…' : 'Check in'}
          </button>
        </form>
      </section>
    </div>
  );
}
