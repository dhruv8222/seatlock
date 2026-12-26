import { Save } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.js';
import Chip from './Chip.jsx';
import FieldError from './FieldError.jsx';
import { ErrorMessage } from './StatusMessage.jsx';

const YEARS = [1, 2, 3, 4, 5, 6];

// Edit my name, school and year. University, role and role type are fixed
// (the server refuses them), so they are not in this form.
export default function ProfileForm({ user, onSaved, onCancel }) {
  const schools = user.university?.schools ?? [];
  const isStudent = user.roleType === 'student';
  const [form, setForm] = useState({ name: user.name, school: user.school ?? '', year: user.year ?? null });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  // Changing a field clears its error message.
  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  };
  const invalid = (name) => (errors[name] ? { 'aria-invalid': 'true', 'aria-describedby': `profile-${name}-error` } : {});

  async function handleSubmit(e) {
    e.preventDefault();
    const found = {};
    if (!form.name.trim()) found.name = 'Enter your name';
    if (!form.school) found.school = 'Choose your school or department';
    if (isStudent && !form.year) found.year = 'Choose your year';
    setErrors(found);
    if (Object.keys(found).length) return;

    // Send only what changed.
    const changes = {};
    if (form.name.trim() !== user.name) changes.name = form.name.trim();
    if (form.school !== user.school) changes.school = form.school;
    if (isStudent && form.year !== user.year) changes.year = form.year;
    if (Object.keys(changes).length === 0) return onCancel();

    setSaving(true);
    setMessage('');
    try {
      await api('/me', { method: 'PATCH', body: changes });
      await onSaved();
    } catch (err) {
      setMessage(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {message && <ErrorMessage onDismiss={() => setMessage('')}>{message}</ErrorMessage>}
      <div className="field">
        <label className="field-label" htmlFor="profile-name">Name</label>
        <input id="profile-name" value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={80} {...invalid('name')} />
        <FieldError id="profile-name-error">{errors.name}</FieldError>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="profile-school">School or department</label>
        <select id="profile-school" value={form.school} onChange={(e) => set('school', e.target.value)} {...invalid('school')}>
          <option value="" disabled>Choose…</option>
          {schools.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select>
        <FieldError id="profile-school-error">{errors.school}</FieldError>
      </div>
      {isStudent && (
        <fieldset className="field">
          <legend className="field-label">Year</legend>
          <div className="chips years">
            {YEARS.map((y) => (
              <Chip key={y} type="radio" name="year" checked={form.year === y} onChange={() => set('year', y)}>
                <span className="chip-word">Year </span>{y}
              </Chip>
            ))}
          </div>
          <FieldError id="profile-year-error">{errors.year}</FieldError>
        </fieldset>
      )}
      <p className="field-hint">Your university and role can't be changed here.</p>
      <div className="button-row">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={18} aria-hidden="true" /> {saving ? 'Saving...' : 'Save changes'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}
