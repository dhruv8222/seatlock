import { ArrowLeft, ArrowRight, Pencil } from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_ICONS } from '../categoryIcons.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  CATEGORY_TEXT, eligibilityText, EVENT_STATUS_TEXT, formatDate, formatPrice, OPEN_TO_TEXT,
} from '../format.js';
import Chip from './Chip.jsx';
import CommunityPicker from './CommunityPicker.jsx';
import FieldError from './FieldError.jsx';
import { Facts } from './LabeledValue.jsx';
import Stepper from './Stepper.jsx';
import { ErrorMessage } from './StatusMessage.jsx';

const STEPS = ['Basics', 'Category and community', 'Eligibility', 'Seating and price', 'Review'];
const YEARS = [1, 2, 3, 4, 5, 6];
// Which status an event can move to. The server checks the same rule.
const NEXT_STATUSES = {
  draft: ['draft', 'published', 'cancelled'],
  published: ['published', 'cancelled'],
  cancelled: ['cancelled'],
};

// <input type="datetime-local"> needs local time as YYYY-MM-DDTHH:mm
function toLocalInput(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
const optionalIso = (local) => (local ? new Date(local).toISOString() : null);

// Checks one step in the browser, so mistakes show where they are made.
// The server still validates the whole event when it is saved.
function checkStep(step, f, community) {
  const e = {};
  if (step === 0) {
    if (!f.title.trim()) e.title = 'Give the event a title';
    if (!f.venue.trim()) e.venue = 'Where is it?';
    if (!f.startsAt) e.startsAt = 'Choose when it starts';
    else if (new Date(f.startsAt) <= new Date()) e.startsAt = 'The start time must be in the future';
    if (f.coverImageUrl && !/^https:\/\//i.test(f.coverImageUrl)) e.coverImageUrl = 'Use a web address starting with https://';
  }
  if (step === 1 && !community) e.community = 'Choose the community organizing this event';
  if (step === 2) {
    const opens = f.registrationOpensAt && new Date(f.registrationOpensAt);
    const closes = f.registrationClosesAt && new Date(f.registrationClosesAt);
    const starts = new Date(f.startsAt);
    if (opens && closes && opens >= closes) e.registrationClosesAt = 'Registration must open before it closes';
    else if (closes && closes > starts) e.registrationClosesAt = 'Registration must close by the start time';
    if (opens && opens >= starts) e.registrationOpensAt = 'Registration must open before the event starts';
  }
  if (step === 3) {
    const price = Number(f.priceRupees);
    if (f.priceRupees === '' || !(price >= 0 && price <= 100000)) e.priceRupees = 'Enter a price from 0 to 100,000';
    const rows = Number(f.rows);
    const seats = Number(f.seatsPerRow);
    if (!Number.isInteger(rows) || rows < 1 || rows > 26) e.rows = 'Rows must be 1 to 26';
    if (!Number.isInteger(seats) || seats < 1 || seats > 50) e.seatsPerRow = 'Seats per row must be 1 to 50';
  }
  return e;
}

// The server's message tells us which step to send the organizer back to.
function stepForServerError(message) {
  if (/title|venue|start time|cover/i.test(message)) return 0;
  if (/communit|category/i.test(message)) return 1;
  if (/registration|school|year|open to|eligib/i.test(message)) return 2;
  if (/price|rows|seats|layout|limit/i.test(message)) return 3;
  return null;
}

// Used by both the create and edit pages: one form in five steps.
export default function EventForm({ event, onSubmit }) {
  const { user } = useAuth();
  const schools = user?.university?.schools ?? [];
  const statusChoices = event ? NEXT_STATUSES[event.status] ?? ['draft'] : ['draft', 'published'];
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    venue: event?.venue ?? '',
    startsAt: toLocalInput(event?.startsAt),
    coverImageUrl: event?.coverImageUrl ?? '',
    category: event?.category ?? 'other',
    openTo: event?.eligibility?.openTo ?? 'all',
    schools: event?.eligibility?.schools ?? [],
    years: event?.eligibility?.years ?? [],
    registrationOpensAt: toLocalInput(event?.registrationOpensAt),
    registrationClosesAt: toLocalInput(event?.registrationClosesAt),
    priceRupees: event ? event.pricePaise / 100 : '',
    rows: event?.rows ?? 10,
    seatsPerRow: event?.seatsPerRow ?? 10,
    maxSeatsPerUser: event?.maxSeatsPerUser ?? 6,
    status: event?.status ?? 'draft',
  });
  // { id, name }: the event's community, or my first one for a new event.
  const [community, setCommunity] = useState(() => {
    if (event?.community?._id) return { id: event.community._id, name: event.community.name };
    const first = user?.communities?.[0];
    return first ? { id: first.id, name: first.name } : null;
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Changing a field clears its error message.
  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  };
  const handleChange = (e) => set(e.target.name, e.target.value);
  const toggle = (name, value) =>
    setForm((f) => ({ ...f, [name]: f[name].includes(value) ? f[name].filter((v) => v !== value) : [...f[name], value] }));
  // Props that link a field to its error message.
  const invalid = (name) => (errors[name] ? { 'aria-invalid': 'true', 'aria-describedby': `ef-${name}-error` } : {});

  function goTo(target) {
    setErrors({});
    setStep(target);
    window.scrollTo({ top: 0 });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const found = checkStep(step, form, community);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (step < STEPS.length - 1) {
      goTo(step + 1);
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
        maxSeatsPerUser: form.maxSeatsPerUser,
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
      const back = stepForServerError(err.message);
      if (back !== null) setStep(back);
      setSaving(false);
    }
  }

  const capacity = Number(form.rows) * Number(form.seatsPerRow) || 0;
  const lastRow = String.fromCharCode(64 + Math.min(Math.max(Number(form.rows) || 1, 1), 26));
  const submitLabel = event ? 'Save changes' : form.status === 'published' ? 'Publish event' : 'Save as draft';

  return (
    <form className="card event-form" onSubmit={handleSubmit} noValidate>
      <Stepper steps={STEPS} current={step} />
      <h2 className="step-title">{STEPS[step]}</h2>
      <ErrorMessage>{error}</ErrorMessage>

      {step === 0 && (
        <div className="form-grid">
          <div className="field full">
            <label className="field-label" htmlFor="ef-title">Title</label>
            <input id="ef-title" name="title" value={form.title} onChange={handleChange} maxLength={120} {...invalid('title')} />
            <FieldError id="ef-title-error">{errors.title}</FieldError>
          </div>
          <div className="field full">
            <label className="field-label" htmlFor="ef-description">Description</label>
            <textarea id="ef-description" name="description" value={form.description} onChange={handleChange} maxLength={2000} rows={4} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ef-venue">Venue</label>
            <input id="ef-venue" name="venue" value={form.venue} onChange={handleChange} maxLength={200} {...invalid('venue')} />
            <FieldError id="ef-venue-error">{errors.venue}</FieldError>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ef-startsAt">Starts at</label>
            <input id="ef-startsAt" type="datetime-local" name="startsAt" value={form.startsAt} onChange={handleChange} {...invalid('startsAt')} />
            <FieldError id="ef-startsAt-error">{errors.startsAt}</FieldError>
          </div>
          <div className="field full">
            <label className="field-label" htmlFor="ef-cover">Cover image URL (optional)</label>
            <input id="ef-cover" type="url" name="coverImageUrl" value={form.coverImageUrl} onChange={handleChange} maxLength={500} placeholder="https://" {...invalid('coverImageUrl')} />
            <span className="field-hint">Without one, the event gets a coloured cover with its category icon.</span>
            <FieldError id="ef-coverImageUrl-error">{errors.coverImageUrl}</FieldError>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="form">
          <fieldset className="field">
            <legend className="field-label">Category</legend>
            <div className="chips">
              {Object.entries(CATEGORY_TEXT).map(([value, text]) => {
                const Icon = CATEGORY_ICONS[value];
                return (
                  <Chip key={value} type="radio" name="category" checked={form.category === value} onChange={() => set('category', value)}>
                    <Icon size={14} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
                    {text}
                  </Chip>
                );
              })}
            </div>
          </fieldset>
          <CommunityPicker value={community} onChange={setCommunity} />
          <FieldError id="ef-community-error">{errors.community}</FieldError>
        </div>
      )}

      {step === 2 && (
        <div className="form">
          <fieldset className="field">
            <legend className="field-label">Open to</legend>
            <div className="chips even" style={{ '--n': 3 }}>
              {Object.entries(OPEN_TO_TEXT).map(([value, text]) => (
                <Chip key={value} type="radio" name="openTo" checked={form.openTo === value} onChange={() => set('openTo', value)}>
                  {text}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="field" aria-describedby="schools-hint">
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
            <fieldset className="field" aria-describedby="years-hint">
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
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="ef-opens">Registration opens (optional)</label>
              <input id="ef-opens" type="datetime-local" name="registrationOpensAt" value={form.registrationOpensAt} onChange={handleChange} {...invalid('registrationOpensAt')} />
              <FieldError id="ef-registrationOpensAt-error">{errors.registrationOpensAt}</FieldError>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ef-closes">Registration closes (optional)</label>
              <input id="ef-closes" type="datetime-local" name="registrationClosesAt" value={form.registrationClosesAt} onChange={handleChange} {...invalid('registrationClosesAt')} />
              <FieldError id="ef-registrationClosesAt-error">{errors.registrationClosesAt}</FieldError>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="form">
          <div className="form-grid">
            <div className="field full">
              <label className="field-label" htmlFor="ef-price">Price per seat (₹)</label>
              <input id="ef-price" type="number" name="priceRupees" value={form.priceRupees} onChange={handleChange} min="0" max="100000" step="0.01" inputMode="decimal" {...invalid('priceRupees')} />
              <span className="field-hint">0 makes it free.</span>
              <FieldError id="ef-priceRupees-error">{errors.priceRupees}</FieldError>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ef-rows">Rows</label>
              <input id="ef-rows" type="number" name="rows" value={form.rows} onChange={handleChange} min="1" max="26" {...invalid('rows')} />
              <span className="field-hint">1 to 26, named A to Z.</span>
              <FieldError id="ef-rows-error">{errors.rows}</FieldError>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ef-seats">Seats per row</label>
              <input id="ef-seats" type="number" name="seatsPerRow" value={form.seatsPerRow} onChange={handleChange} min="1" max="50" {...invalid('seatsPerRow')} />
              <span className="field-hint">1 to 50.</span>
              <FieldError id="ef-seatsPerRow-error">{errors.seatsPerRow}</FieldError>
            </div>
          </div>
          <fieldset className="field">
            <legend className="field-label">Seats per person</legend>
            <div className="chips years" aria-describedby="ef-limit-hint">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <Chip key={n} type="radio" name="maxSeatsPerUser" checked={form.maxSeatsPerUser === n} onChange={() => set('maxSeatsPerUser', n)}>
                  {n}
                </Chip>
              ))}
            </div>
            <span className="field-hint" id="ef-limit-hint">
              The most seats one person can hold or book. Free events often use 1 or 2, so nobody takes a whole row.
            </span>
          </fieldset>
          <div className="capacity" role="status">
            <strong>{capacity}</strong> seats in rows A–{lastRow}
            {event && <span className="muted"> · Changing the layout is blocked while seats are held or booked.</span>}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="form review">
          {[
            [0, [['Title', form.title, true], ['Venue', form.venue], ['Starts', form.startsAt && formatDate(form.startsAt)], ['Cover', form.coverImageUrl ? 'Image set' : 'Category colour']]],
            [1, [['Category', CATEGORY_TEXT[form.category]], ['Community', community?.name]]],
            [2, [
              ['Who can register', eligibilityText({ ...form, years: form.openTo === 'faculty_staff' ? [] : form.years }, schools), true],
              ['Registration opens', form.registrationOpensAt ? formatDate(form.registrationOpensAt) : 'When published'],
              ['Registration closes', form.registrationClosesAt ? formatDate(form.registrationClosesAt) : 'When it starts'],
            ]],
            [3, [
              ['Price', formatPrice(Math.round(Number(form.priceRupees) * 100))],
              ['Seats', `${capacity} (A–${lastRow})`],
              ['Seats per person', `Up to ${form.maxSeatsPerUser}`],
            ]],
          ].map(([target, items]) => (
            <section key={target} className="review-block">
              <div className="section-head">
                <h3>{STEPS[target]}</h3>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => goTo(target)}>
                  <Pencil size={14} aria-hidden="true" /> Edit<span className="visually-hidden"> {STEPS[target]}</span>
                </button>
              </div>
              <Facts items={items} />
            </section>
          ))}
          <fieldset className="field">
            <legend className="field-label">Status</legend>
            <div className="chips">
              {statusChoices.map((s) => (
                <Chip key={s} type="radio" name="status" checked={form.status === s} onChange={() => set('status', s)}>
                  {s === 'published' && form.status !== 'published' && !event ? 'Publish now' : EVENT_STATUS_TEXT[s]}
                </Chip>
              ))}
            </div>
            <span className="field-hint">
              {form.status === 'draft' && 'Drafts are visible only to you.'}
              {form.status === 'published' && 'Everyone at your university can see and book it.'}
              {form.status === 'cancelled' && 'Cancelling releases held seats. It is blocked if any booking is confirmed.'}
            </span>
          </fieldset>
        </div>
      )}

      <div className="step-foot">
        {step > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => goTo(step - 1)}>
            <ArrowLeft size={18} aria-hidden="true" /> Back
          </button>
        )}
        <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
          {step < STEPS.length - 1 ? <>Continue <ArrowRight size={18} aria-hidden="true" /></> : saving ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
