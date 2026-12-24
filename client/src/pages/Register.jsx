import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorMessage } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await register(name, email, password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card auth-card">
      <h1>Create your account</h1>
      <p className="lead">Book seats for college events in seconds.</p>

      <form className="form" onSubmit={handleSubmit}>
        <ErrorMessage>{error}</ErrorMessage>
        <label className="field">
          <span className="field-label">Name</span>
          <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </label>
        <label className="field">
          <span className="field-label">Email</span>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required aria-describedby="password-hint" />
          <span className="field-hint" id="password-hint">At least 8 characters.</span>
        </label>
        <button type="submit" className="btn btn-primary btn-block">Sign up</button>
      </form>

      <p className="form-footer">Already have an account? <Link to="/login">Log in</Link></p>
    </section>
  );
}
