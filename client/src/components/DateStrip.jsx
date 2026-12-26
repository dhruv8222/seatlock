import { dayKey } from '../format.js';

const DAYS = 14;

// "Any date" and the next 14 days. A dot marks days that have events.
// value: a dayKey ("2026-12-28") or '' for any date.
export default function DateStrip({ value, onChange, eventDays }) {
  const today = new Date();
  const days = Array.from({ length: DAYS }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i));

  return (
    <div className="date-strip" role="group" aria-label="Filter by date">
      <button type="button" className="date-chip any" aria-pressed={value === ''} onClick={() => onChange('')}>
        Any date
      </button>
      {days.map((day, i) => {
        const key = dayKey(day);
        const has = eventDays.has(key);
        const long = day.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
        return (
          <button
            key={key}
            type="button"
            className="date-chip"
            aria-pressed={value === key}
            aria-label={`${i === 0 ? 'Today, ' : ''}${long}${has ? ', has events' : ''}`}
            onClick={() => onChange(value === key ? '' : key)}
          >
            <span className="dow" aria-hidden="true">{i === 0 ? 'Today' : day.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
            <span className="dom" aria-hidden="true">{day.getDate()}</span>
            {has && <span className="dot" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
