import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { chooseUniversity } from '../universityChoice.js';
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

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!universities) return <Loading label="Loading universities..." />;

  return (
    <section className="card auth-card">
      <h1>Choose your university</h1>
      <p className="lead">You'll see events at the university you choose.</p>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field-label">University</span>
          <select value={selected} onChange={(e) => setSelected(e.target.value)} required>
            {universities.map((u) => (
              <option key={u.shortCode} value={u.shortCode}>{u.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-block">Show events</button>
      </form>
      <p className="form-footer">Have an account? <Link to="/login">Log in</Link></p>
    </section>
  );
}
