// A small grey label above a value. items: [[label, value], ...]
// Empty values are skipped. Use `wide` to let a row span the full width.
export function Facts({ items, className = '' }) {
  return (
    <dl className={`facts ${className}`}>
      {items
        .filter(([, value]) => value !== null && value !== undefined && value !== '')
        .map(([label, value, wide]) => (
          <div key={label} className={wide ? 'wide' : undefined}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
