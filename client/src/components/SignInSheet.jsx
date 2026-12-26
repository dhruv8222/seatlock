import { Lock } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

// "Sign in to reserve seats". A native <dialog>: it traps focus, closes on
// Escape, and gives focus back when it closes. `next` is where to return.
export default function SignInSheet({ open, onClose, next }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const query = `?next=${encodeURIComponent(next)}`;
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="signin-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()} // a click on the backdrop
    >
      <div className="sheet-body">
        <span className="sheet-icon" aria-hidden="true"><Lock /></span>
        <h2 id="signin-title">Sign in to reserve seats</h2>
        <p className="muted">Seats are held in your name for 5 minutes while you pay. You'll come straight back here.</p>
        <div className="button-row">
          <Link to={`/login${query}`} className="btn btn-primary btn-lg">Sign in</Link>
          <Link to={`/register${query}`} className="btn btn-secondary">Create an account</Link>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Not now</button>
        </div>
      </div>
    </dialog>
  );
}
