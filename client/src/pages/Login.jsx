import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '../components/AppShell.jsx';
import FieldError from '../components/FieldError.jsx';
import PasswordField from '../components/PasswordField.jsx';
import { ErrorMessage } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { nextPath } from '../nextPath.js';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = nextPath(location.search);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const found = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = 'Enter your email address';
    if (!password) found.password = 'Enter your password';
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await login(email, password);
      navigate(next, { replace: true });
    } catch (err) {
      // The server gives one message for a wrong email or password, on purpose.
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <section className="card auth-card" aria-labelledby="login-title">
        <Logo />
        <div style={{ display: 'grid', gap: 6 }}>
          <h1 id="login-title">Welcome back</h1>
          <p className="muted">Log in to reserve seats and see your tickets.</p>
        </div>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <ErrorMessage>{error}</ErrorMessage>
          <div className="field">
            <label className="field-label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setErrors((old) => ({ ...old, email: undefined })); }}
              aria-invalid={errors.email ? 'true' : undefined}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
            />
            <FieldError id="login-email-error">{errors.email}</FieldError>
          </div>
          <PasswordField value={password} onChange={(v) => { setPassword(v); setErrors((old) => ({ ...old, password: undefined })); }} autoComplete="current-password" error={errors.password} />
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? 'Logging in...' : 'Log in'}
          </button>
        </form>

        <p className="muted auth-foot">
          New here? <Link to={`/register${location.search}`}>Create an account</Link>
        </p>
      </section>
    </div>
  );
}
