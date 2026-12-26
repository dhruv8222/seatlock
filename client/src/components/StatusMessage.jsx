import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react';

// Shared loading, empty and error states, so every page looks the same.

export function Loading({ label = 'Loading...' }) {
  return (
    <div className="state plain" role="status">
      <LoaderCircle className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

// icon: a lucide icon component.
export function EmptyState({ icon: Icon = Inbox, title, children, action, plain = false }) {
  return (
    <div className={`state ${plain ? 'plain' : ''}`}>
      <span className="state-icon" aria-hidden="true"><Icon /></span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorMessage({ children, onDismiss }) {
  if (!children) return null;
  return (
    <p className="alert alert-error" role="alert">
      <CircleAlert size={18} aria-hidden="true" />
      <span className="alert-text">{children}</span>
      {onDismiss && <button type="button" onClick={onDismiss}>Dismiss</button>}
    </p>
  );
}
