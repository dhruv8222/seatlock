import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorMessage } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getChosenUniversity } from '../universityChoice.js';

const ROLE_TYPES = [
  ['student', 'Student'],
  ['faculty', 'Faculty'],
  ['staff', 'Staff'],
];

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [universities, setUniversities] = useState([]);
  const [universityId, setUniversityId] = useState('');
  const [roleType, setRoleType] = useState('student');
  const [school, setSchool] = useState('');
  const [year, setYear] = useState('1');
  const [error, setError] = useState('');

  // Only universities that exist on the server. Start with the visitor's choice.
  useEffect(() => {
    api('/universities')
      .then((data) => {
        setUniversities(data.universities);
        const chosen = data.universities.find((u) => u.shortCode === getChosenUniversity()?.shortCode);
        setUniversityId((chosen ?? data.universities[0])?.id ?? '');
      })
      .catch((err) => setError(err.message));
  }, []);

  const schools = universities.find((u) => u.id === universityId)?.schools ?? [];

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await register({
        name,
        email,
        password,
        universityId,
        roleType,
        school,
        year: roleType === 'student' ? Number(year) : undefined,
      });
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
          <span className="field-label">University</span>
          <select value={universityId} onChange={(e) => { setUniversityId(e.target.value); setSchool(''); }} required>
            {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">I am</span>
          <select value={roleType} onChange={(e) => setRoleType(e.target.value)} required>
            {ROLE_TYPES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">School or department</span>
          <select value={school} onChange={(e) => setSchool(e.target.value)} required>
            <option value="" disabled>Choose…</option>
            {schools.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        {roleType === 'student' && (
          <label className="field">
            <span className="field-label">Year</span>
            <select value={year} onChange={(e) => setYear(e.target.value)} required>
              {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>Year {y}</option>)}
            </select>
          </label>
        )}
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
