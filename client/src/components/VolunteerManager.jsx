import { UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Avatar from './Avatar.jsx';
import { ErrorMessage } from './StatusMessage.jsx';

// On the organizer's own event page: who may check in tickets.
export default function VolunteerManager({ eventId }) {
  const [volunteers, setVolunteers] = useState(null);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/events/${eventId}/volunteers`)
      .then((data) => setVolunteers(data.volunteers))
      .catch((err) => setMessage(err.message));
  }, [eventId]);

  async function handleAdd(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const data = await api(`/events/${eventId}/volunteers`, { method: 'POST', body: { email } });
      setVolunteers((list) => [...(list ?? []), data.volunteer]);
      setEmail('');
    } catch (err) {
      setMessage(err.message); // e.g. "No account uses this email..."
    }
    setBusy(false);
  }

  async function handleRemove(volunteer) {
    if (!window.confirm(`Remove ${volunteer.name} as a volunteer?`)) return;
    setMessage('');
    try {
      await api(`/events/${eventId}/volunteers/${volunteer.id}`, { method: 'DELETE' });
      setVolunteers((list) => list.filter((v) => v.id !== volunteer.id));
    } catch (err) {
      setMessage(err.message);
    }
  }

  return (
    <section className="card volunteers" aria-labelledby="volunteers-heading">
      <div style={{ display: 'grid', gap: 4 }}>
        <h2 id="volunteers-heading">Volunteers</h2>
        <p className="muted">Volunteers can check in tickets for this event. They need a SeatLock account first.</p>
      </div>

      {volunteers?.length > 0 && (
        <ul className="volunteer-list">
          {volunteers.map((volunteer) => (
            <li key={volunteer.id}>
              <Avatar name={volunteer.name} size="sm" />
              <span className="volunteer-who">
                <strong>{volunteer.name}</strong>
                <span className="muted">{volunteer.email}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => handleRemove(volunteer)} aria-label={`Remove ${volunteer.name}`}>
                <X size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {volunteers?.length === 0 && <p className="muted">No volunteers yet.</p>}

      <form className="volunteer-add" onSubmit={handleAdd}>
        <label className="field">
          <span className="field-label">Add by email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} placeholder="name@university.edu" />
        </label>
        <button type="submit" className="btn btn-dark" disabled={busy}>
          <UserPlus size={18} aria-hidden="true" /> {busy ? 'Adding…' : 'Add volunteer'}
        </button>
      </form>
      <ErrorMessage>{message}</ErrorMessage>
    </section>
  );
}
