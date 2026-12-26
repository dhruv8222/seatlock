import { Camera, CameraOff, Keyboard, ScanLine, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import QrScanner from '../components/QrScanner.jsx';
import ScanResultCard from '../components/ScanResultCard.jsx';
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
      return { kind: 'ok', title: 'Checked in', who };
    case 'already_checked_in':
      return { kind: 'bad', title: `Already checked in at ${formatTime(body.checkedInAt)}`, who };
    case 'wrong_event':
      return {
        kind: 'bad',
        title: 'Wrong event',
        detail: body.otherEvent ? `This ticket is for ${body.otherEvent}.` : 'This ticket is for another event.',
      };
    case 'not_confirmed':
      return { kind: 'bad', title: 'Not confirmed', detail: `This booking is ${body.status}. Do not let them in.` };
    case 'unknown_code':
      return { kind: 'bad', title: 'Unknown ticket', detail: 'Check the code and try again.' };
    default:
      // 429, 403, no connection...: not a verdict on the ticket.
      return { kind: 'warn', title: status === 429 ? 'Slow down' : "Couldn't check in", detail: body.message };
  }
}

// Clears a result card on its own after a while, so the screen is ready
// for the next person. The 10-second repeat filter still applies.
const RESULT_SHOWN_MS = 6000;

export default function CheckIn() {
  const navigate = useNavigate();
  const [manualOpen, setManualOpen] = useState(false);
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

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), RESULT_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [result]);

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

  if (loadError) {
    return <div className="page narrow"><EmptyState icon={ScanLine} title="We couldn't load check-in">{loadError}</EmptyState></div>;
  }
  if (!events) return <Loading label="Loading your events..." />;
  if (events.length === 0) {
    return (
      <div className="page narrow">
        <EmptyState
          icon={ScanLine}
          title="No events to check in"
          action={<Link to="/events" className="btn btn-primary">Browse events</Link>}
        >
          Ask an event's organizer to add you as a volunteer.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="checkin-screen on-ink">
      <header className="checkin-top">
        <button type="button" className="btn btn-ghost btn-icon on-ink close-scan" onClick={() => navigate(-1)} aria-label="Close check-in">
          <X size={22} aria-hidden="true" />
        </button>
        <label className="field checkin-event">
          <span className="label">Checking in for</span>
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
      </header>

      <div className="checkin-stage">
        {scanning ? (
          <QrScanner onCode={handleScan} />
        ) : (
          <div className="scanner idle">
            <ScanLine size={56} aria-hidden="true" />
            <p>Point the camera at a ticket's QR code.</p>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setScanning(true)}>
              <Camera size={20} aria-hidden="true" /> Start camera
            </button>
          </div>
        )}
        {result && (
          <div className="checkin-result-layer">
            <ScanResultCard result={result} onNext={scanNext} />
          </div>
        )}
      </div>

      <div className="checkin-bottom">
        {scanning && (
          <button type="button" className="btn btn-ghost on-ink" onClick={() => setScanning(false)}>
            <CameraOff size={18} aria-hidden="true" /> Stop camera
          </button>
        )}
        <button type="button" className="btn btn-ghost on-ink" aria-expanded={manualOpen} onClick={() => setManualOpen(!manualOpen)}>
          <Keyboard size={18} aria-hidden="true" /> Type a code
        </button>
        {manualOpen && (
          <form className="manual-code" onSubmit={handleManual}>
            <label className="field">
              <span className="visually-hidden">Ticket code</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="K7QM-3XRD-…"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck="false"
                maxLength={40}
                autoFocus
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Checking…' : 'Check in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
