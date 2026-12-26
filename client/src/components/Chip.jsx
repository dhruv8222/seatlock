import { Check } from 'lucide-react';

// A checkbox (or radio) drawn as a pill: tick and label together,
// filled when chosen. Still a real input, so the keyboard works as usual.
export default function Chip({ type = 'checkbox', name, checked, onChange, children }) {
  return (
    <label className="chip">
      <input type={type} name={name} checked={checked} onChange={onChange} />
      <span className="chip-tick" aria-hidden="true"><Check /></span>
      <span>{children}</span>
    </label>
  );
}
