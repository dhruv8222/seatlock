import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { CATEGORY_TEXT, EVENT_STATUS_TEXT, OPEN_TO_TEXT } from '../format.js';
import CommunityPicker from './CommunityPicker.jsx';
import { ErrorMessage } from './StatusMessage.jsx';

const YEARS = [1, 2, 3, 4, 5, 6];
// Which status an event can move to. The server checks the same rule.
const NEXT_STATUSES = {
  draft: ['draft', 'published', 'cancelled'],
  published: ['published', 'cancelled'],
  cancelled: ['cancelled'],
};

// <input type="datetime-local"> needs local time as YYYY-MM-DDTHH:mm
function toLocalInput(isoDate) {
  const date = new Date(isoDate);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// A checkbox shown as a pill: tick and label together, highlighted when
// ticked. It is still a real checkbox, so the keyboard works as usual.
function Chip({ checked, onChange, children }) {
  return (
    <label className="chip">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="chip-tick" aria-hidden="true">✓</span>
      <span>{children}</span>
    </label>
  );
}

const optionalLocalInput = (isoDate) => (isoDate ? toLocalInput(isoDate) : '');
const optionalIso = (local) => (local ? new Date(local).toISOString() : null);

// Used by both the create and edit pages.
export default function EventForm({ event, submitLabel, onSubmit }) {
  const { user } = useAuth();
  const schools = user?.university?.schools ?? [];
  const statusChoices = event ? NEXT_STATUSES[event.status] ?? ['draft'] : ['draft', 'published'];
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    venue: event?.venue ?? '',
    startsAt: event ? toLocalInput(event.startsAt) : '',
    priceRupees: event ? event.pricePaise / 100 : '',
    rows: event?.rows ?? 10,
    seatsPerRow: event?.seatsPerRow ?? 10,
    category: event?.category ?? 'other',
    openTo: event?.eligibility?.openTo ?? 'all',
    schools: event?.eligibility?.schools ?? [],
    years: event?.eligibility?.years ?? [],
    coverImageUrl: event?.coverImageUrl ?? '',
    registrationOpensAt: optionalLocalInput(event?.registrationOpensAt),
    registrationClosesAt: optionalLocalInput(event?.registrationClosesAt),
    status: event?.status ?? 'draft',
  });
  // { id, name }: the event's community, or my first one for a new event.
  const [community, setCommunity] = useState(() => {
    if (event?.community?._id) return { id: event.community._id, name: event.community.name };
    const first = user?.communities?.[0];
    return first ? { id: first.id, name: first.name } : null;
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  // Checkbox lists (schools, years): add or remove one value.
  function toggle(name, value) {
    const list = form[name];
    setForm({ ...form, [name]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!community) {
      setError('Choose the community organizing this event');
      return;
    }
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
        community: community.id,
        category: form.category,
        eligibility: {
          openTo: form.openTo,
          schools: form.schools,
          years: form.openTo === 'faculty_staff' ? [] : form.years,
        },
        coverImageUrl: form.coverImageUrl || null,
        registrationOpensAt: optionalIso(form.registrationOpensAt),
        registrationClosesAt: optionalIso(form.registrationClosesAt),
        status: form.status,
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
        <CommunityPicker value={community} onChange={setCommunity} />
        <label className="field">
          <span className="field-label">Category</span>
          <select name="category" value={form.category} onChange={handleChange}>
            {Object.entries(CATEGORY_TEXT).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
        <label className="field full">
          <span className="field-label">Cover image URL (optional)</span>
          <input type="url" name="coverImageUrl" value={form.coverImageUrl} onChange={handleChange} maxLength={500} placeholder="https://" />
        </label>
        <label className="field">
          <span className="field-label">Open to</span>
          <select name="openTo" value={form.openTo} onChange={handleChange}>
            {Object.entries(OPEN_TO_TEXT).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select name="status" value={form.status} onChange={handleChange}>
            {statusChoices.map((s) => <option key={s} value={s}>{EVENT_STATUS_TEXT[s]}</option>)}
          </select>
          <span className="field-hint">Drafts are visible only to you.</span>
        </label>
        <fieldset className="field full" aria-describedby="schools-hint">
          <legend className="field-label">Schools</legend>
          <div className="chips">
            {schools.map((s) => (
              <Chip key={s.code} checked={form.schools.includes(s.code)} onChange={() => toggle('schools', s.code)}>
                {s.name}
              </Chip>
            ))}
          </div>
          <span className="field-hint" id="schools-hint">None selected = all schools.</span>
        </fieldset>
        {form.openTo !== 'faculty_staff' && (
          <fieldset className="field full" aria-describedby="years-hint">
            <legend className="field-label">Student years</legend>
            <div className="chips years">
              {YEARS.map((y) => (
                <Chip key={y} checked={form.years.includes(y)} onChange={() => toggle('years', y)}>
                  <span className="chip-word">Year </span>{y}
                </Chip>
              ))}
            </div>
            <span className="field-hint" id="years-hint">None selected = all years.</span>
          </fieldset>
        )}
        <label className="field">
          <span className="field-label">Registration opens (optional)</span>
          <input type="datetime-local" name="registrationOpensAt" value={form.registrationOpensAt} onChange={handleChange} />
        </label>
        <label className="field">
          <span className="field-label">Registration closes (optional)</span>
          <input type="datetime-local" name="registrationClosesAt" value={form.registrationClosesAt} onChange={handleChange} />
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
