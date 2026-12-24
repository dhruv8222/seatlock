import { useState } from 'react';
import { ErrorMessage } from './StatusMessage.jsx';

// <input type="datetime-local"> needs local time as YYYY-MM-DDTHH:mm
function toLocalInput(isoDate) {
  const date = new Date(isoDate);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// Used by both the create and edit pages.
export default function EventForm({ event, submitLabel, onSubmit }) {
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    venue: event?.venue ?? '',
    startsAt: event ? toLocalInput(event.startsAt) : '',
    priceRupees: event ? event.pricePaise / 100 : '',
    rows: event?.rows ?? 10,
    seatsPerRow: event?.seatsPerRow ?? 10,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSubmit({
        title: form.title,
        description: form.description,
        venue: form.venue,
        startsAt: new Date(form.startsAt).toISOString(),
        pricePaise: Math.round(Number(form.priceRupees) * 100),
        rows: Number(form.rows),
        seatsPerRow: Number(form.seatsPerRow),
      });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="form-grid">
        <label className="field full">
          <span className="field-label">Title</span>
          <input name="title" value={form.title} onChange={handleChange} maxLength={120} required />
        </label>
        <label className="field full">
          <span className="field-label">Description</span>
          <textarea name="description" value={form.description} onChange={handleChange} maxLength={2000} rows={4} />
        </label>
        <label className="field full">
          <span className="field-label">Venue</span>
          <input name="venue" value={form.venue} onChange={handleChange} maxLength={200} required />
        </label>
        <label className="field">
          <span className="field-label">Starts at</span>
          <input type="datetime-local" name="startsAt" value={form.startsAt} onChange={handleChange} required />
        </label>
        <label className="field">
          <span className="field-label">Price per seat (₹)</span>
          <input type="number" name="priceRupees" value={form.priceRupees} onChange={handleChange} min="0" max="100000" step="0.01" required />
        </label>
        <label className="field">
          <span className="field-label">Rows</span>
          <input type="number" name="rows" value={form.rows} onChange={handleChange} min="1" max="26" required aria-describedby="rows-hint" />
          <span className="field-hint" id="rows-hint">1 to 26, named A to Z.</span>
        </label>
        <label className="field">
          <span className="field-label">Seats per row</span>
          <input type="number" name="seatsPerRow" value={form.seatsPerRow} onChange={handleChange} min="1" max="50" required aria-describedby="seats-hint" />
          <span className="field-hint" id="seats-hint">1 to 50.</span>
        </label>
      </div>
      <div className="button-row">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
