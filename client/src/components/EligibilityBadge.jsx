import { CircleCheck, Lock, Users } from 'lucide-react';
import { eligibilityHint } from '../eligibilityHint.js';

const SHORT = { all: 'Open to all', students: 'Students only', faculty_staff: 'Faculty & staff' };

// Logged in: whether I can register (a hint; the server decides).
// Logged out: who the event is open to.
export default function EligibilityBadge({ event, user, glass = false }) {
  const hint = eligibilityHint(event, user);
  if (hint) {
    return (
      <span className={`badge ${glass ? 'glass' : hint.ok ? 'good' : 'warn'}`}>
        {hint.ok ? <CircleCheck aria-hidden="true" /> : <Lock aria-hidden="true" />}
        {hint.text}
      </span>
    );
  }
  return (
    <span className={`badge ${glass ? 'glass' : ''}`}>
      <Users aria-hidden="true" />
      {whoText(event.eligibility ?? {})}
    </span>
  );
}

// "Open to all", "Selected schools", "Students only · selected years", ...
function whoText({ openTo = 'all', schools = [], years = [] }) {
  const limits = [schools.length && 'schools', years.length && 'years'].filter(Boolean);
  if (limits.length === 0) return SHORT[openTo] ?? SHORT.all;
  const start = openTo === 'all' ? 'Selected' : `${SHORT[openTo]} · selected`;
  return `${start} ${limits.join(' and ')}`;
}
