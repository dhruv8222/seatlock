import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Logo } from '../components/AppShell.jsx';
import Chip from '../components/Chip.jsx';
import FieldError from '../components/FieldError.jsx';
import PasswordField from '../components/PasswordField.jsx';
import Stepper from '../components/Stepper.jsx';
import { ErrorMessage } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLE_TYPE_TEXT } from '../format.js';
import { nextPath } from '../nextPath.js';
import { getChosenUniversity } from '../universityChoice.js';

const STEPS = ['Account', 'University and role', 'School and year'];
const YEARS = [1, 2, 3, 4, 5, 6];

// Checks one step in the browser. The server checks everything again.
function checkStep(step, f) {
  const e = {};
  if (step === 0) {
    if (!f.name.trim()) e.name = 'Enter your name';
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = 'Enter a valid email address';
    if (f.password.length < 8) e.password = 'Use at least 8 characters';
  }
  if (step === 1) {
    if (!f.universityId) e.universityId = 'Choose your university';
    if (!f.roleType) e.roleType = 'Choose one';
  }
  if (step === 2) {
    if (!f.school) e.school = 'Choose your school';
    if (f.roleType === 'student' && !f.year) e.year = 'Choose your year';
  }
  return e;
}

// The server's message tells us which step to go back to.
function stepForServerError(message) {
  if (/email|password|name/i.test(message)) return 0;
  if (/university|role/i.test(message)) return 1;
  if (/school|year/i.test(message)) return 2;
  return null;
}

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [universities, setUniversities] = useState([]);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name: '', email: '', password: '', universityId: '', roleType: 'student', school: '', year: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Only universities that exist on the server. Start with the visitor's choice.
  useEffect(() => {
    api('/universities')
      .then((data) => {
        setUniversities(data.universities);
        const chosen = data.universities.find((u) => u.shortCode === getChosenUniversity()?.shortCode);
        setForm((f) => ({ ...f, universityId: f.universityId || ((chosen ?? data.universities[0])?.id ?? '') }));
      })
      .catch((err) => setError(err.message));
  }, []);

  const schools = universities.find((u) => u.id === form.universityId)?.schools ?? [];
  // Changing a field clears its error message.
  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  };
  const invalid = (name) => (errors[name] ? { 'aria-invalid': 'true', 'aria-describedby': `reg-${name}-error` } : {});

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const found = checkStep(step, form);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return;
    }

    setBusy(true);
    try {
      await register({
        ...form,
        year: form.roleType === 'student' ? Number(form.year) : undefined,
      });
      navigate(nextPath(location.search), { replace: true });
    } catch (err) {
      setError(err.message);
      const back = stepForServerError(err.message);
      if (back !== null) setStep(back);
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <section className="card auth-card" aria-labelledby="register-title">
        <Logo />
        <div style={{ display: 'grid', gap: 6 }}>
          <h1 id="register-title">Create your account</h1>
          <p className="muted">Step {step + 1} of 3: {STEPS[step]}</p>
        </div>
        <Stepper steps={STEPS} current={step} />

        <form className="form" onSubmit={handleSubmit} noValidate>
          <ErrorMessage>{error}</ErrorMessage>

          {step === 0 && (
            <>
              <div className="field">
                <label className="field-label" htmlFor="reg-name">Full name</label>
                <input id="reg-name" value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={80} {...invalid('name')} />
                <FieldError id="reg-name-error">{errors.name}</FieldError>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="reg-email">Email</label>
                <input id="reg-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" {...invalid('email')} />
                <FieldError id="reg-email-error">{errors.email}</FieldError>
              </div>
              <PasswordField
                value={form.password}
                onChange={(v) => set('password', v)}
                autoComplete="new-password"
                hint="At least 8 characters."
                error={errors.password}
              />
            </>
          )}

          {step === 1 && (
            <>
              <div className="field">
                <label className="field-label" htmlFor="reg-university">University</label>
                <select
                  id="reg-university"
                  value={form.universityId}
                  onChange={(e) => setForm((f) => ({ ...f, universityId: e.target.value, school: '' }))}
                  {...invalid('universityId')}
                >
                  {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <FieldError id="reg-universityId-error">{errors.universityId}</FieldError>
              </div>
              <fieldset className="field">
                <legend className="field-label">I am</legend>
                <div className="chips even" style={{ '--n': 3 }}>
                  {Object.entries(ROLE_TYPE_TEXT).map(([value, text]) => (
                    <Chip key={value} type="radio" name="roleType" checked={form.roleType === value} onChange={() => set('roleType', value)}>
                      {text}
                    </Chip>
                  ))}
                </div>
                <FieldError id="reg-roleType-error">{errors.roleType}</FieldError>
              </fieldset>
            </>
          )}

          {step === 2 && (
            <>
              <div className="field">
                <label className="field-label" htmlFor="reg-school">School or department</label>
                <select id="reg-school" value={form.school} onChange={(e) => set('school', e.target.value)} {...invalid('school')}>
                  <option value="" disabled>Choose…</option>
                  {schools.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                </select>
                <FieldError id="reg-school-error">{errors.school}</FieldError>
              </div>
              {form.roleType === 'student' && (
                <fieldset className="field">
                  <legend className="field-label">Year</legend>
                  <div className="chips years">
                    {YEARS.map((y) => (
                      <Chip key={y} type="radio" name="year" checked={Number(form.year) === y} onChange={() => set('year', y)}>
                        <span className="chip-word">Year </span>{y}
                      </Chip>
                    ))}
                  </div>
                  <FieldError id="reg-year-error">{errors.year}</FieldError>
                </fieldset>
              )}
            </>
          )}

          <div className="step-foot">
            {step > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => { setErrors({}); setStep(step - 1); }}>
                <ArrowLeft size={18} aria-hidden="true" /> Back
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
              {step < STEPS.length - 1 ? <>Continue <ArrowRight size={18} aria-hidden="true" /></> : busy ? 'Creating account...' : 'Create account'}
            </button>
          </div>
        </form>

        <p className="muted auth-foot">
          Have an account? <Link to={`/login${location.search}`}>Log in</Link>
        </p>
      </section>
    </div>
  );
}
