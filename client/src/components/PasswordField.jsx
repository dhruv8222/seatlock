import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import FieldError from './FieldError.jsx';

// A password input with a show/hide button. The button says what it does
// ("Show password") and aria-pressed says whether the password is shown.
export default function PasswordField({ label = 'Password', value, onChange, autoComplete, error, hint, minLength }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="password">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={described}
        />
        <button
          type="button"
          className="btn btn-icon"
          onClick={() => setShown(!shown)}
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
        >
          {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {hint && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
