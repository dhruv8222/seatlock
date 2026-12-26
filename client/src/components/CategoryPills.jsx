import { LayoutGrid } from 'lucide-react';
import { CATEGORY_ICONS } from '../categoryIcons.js';
import { CATEGORY_TEXT } from '../format.js';

// "All" plus every category that has at least one event.
// aria-pressed tells screen readers which one is on.
export default function CategoryPills({ categories, value, onChange }) {
  return (
    <div className="pill-row" role="group" aria-label="Filter by category">
      <button type="button" className="pill" aria-pressed={value === ''} onClick={() => onChange('')}>
        <LayoutGrid aria-hidden="true" /> All
      </button>
      {categories.map((category) => {
        const Icon = CATEGORY_ICONS[category] ?? CATEGORY_ICONS.other;
        return (
          <button
            key={category}
            type="button"
            className="pill"
            aria-pressed={value === category}
            onClick={() => onChange(value === category ? '' : category)}
          >
            <Icon aria-hidden="true" /> {CATEGORY_TEXT[category] ?? category}
          </button>
        );
      })}
    </div>
  );
}
