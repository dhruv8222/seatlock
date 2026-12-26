import { initials } from '../format.js';

// Initials in a mint circle. No photos: the API has none.
export default function Avatar({ name, size = '' }) {
  return (
    <span className={`avatar ${size}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
