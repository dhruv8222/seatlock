// Shared loading, empty and error states, so every page looks the same.

export function Loading({ label = 'Loading...' }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({ icon = '◎', title, children, action }) {
  return (
    <div className="state">
      <span className="state-icon" aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorMessage({ children }) {
  if (!children) return null;
  return <p className="alert alert-error" role="alert">{children}</p>;
}
