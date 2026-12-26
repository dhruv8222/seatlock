import { useState } from 'react';
import { CATEGORY_ICONS } from '../categoryIcons.js';

// Picks one of five gradients from the category name, so the same
// category always looks the same.
function gradientFor(category = 'other') {
  let sum = 0;
  for (const ch of category) sum += ch.charCodeAt(0);
  return `g${sum % 5}`;
}

// The event's cover image, or a gradient with its category icon.
// Decorative (alt=""): the title is always written next to it.
export default function EventCover({ event, className = '', children }) {
  const [broken, setBroken] = useState(false);
  const Icon = CATEGORY_ICONS[event.category] ?? CATEGORY_ICONS.other;
  const hasImage = event.coverImageUrl && !broken;
  return (
    <div className={`cover ${gradientFor(event.category)} ${className}`}>
      {hasImage ? (
        <img src={event.coverImageUrl} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span className="cover-fallback" aria-hidden="true"><Icon /></span>
      )}
      {children}
    </div>
  );
}
