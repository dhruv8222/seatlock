import { Building2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { chooseUniversity } from '../universityChoice.js';
import { Logo } from './AppShell.jsx';
import { ErrorMessage, Loading } from './StatusMessage.jsx';

// For logged-out visitors. Lists only universities that exist on the server.
export default function UniversityPicker({ onChosen }) {
  const [universities, setUniversities] = useState(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/universities')
      .then((data) => {
        setUniversities(data.universities);
        if (data.universities.length) setSelected(data.universities[0].shortCode);
      })
      .catch((err) => setError(err.message));
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    const university = universities.find((u) => u.shortCode === selected);
    chooseUniversity(university);
    onChosen(university);
  }

  return (
    <div className="picker-screen">
      <section className="card picker-card" aria-labelledby="picker-title">
        <span className="state-icon" aria-hidden="true"><Building2 /></span>
        <div style={{ display: 'grid', gap: 8 }}>
          <h1 id="picker-title">Choose your university</h1>
          <p className="lead">See what's on, pick your seats, and get in with a QR ticket.</p>
        </div>
        <ErrorMessage>{error}</ErrorMessage>
        {!universities && !error && <Loading label="Loading universities..." />}
        {universities && (
          <form className="form" onSubmit={handleSubmit}>
            <label className="field">
              <span className="field-label">University</span>
              <select value={selected} onChange={(e) => setSelected(e.target.value)} required>
                {universities.map((u) => (
                  <option key={u.shortCode} value={u.shortCode}>{u.name}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn-primary btn-lg btn-block">Show events</button>
          </form>
        )}
        <p className="muted">Have an account? <Link to="/login">Log in</Link></p>
      </section>
      <div className="picker-brand" aria-hidden="true"><Logo /></div>
    </div>
  );
}
