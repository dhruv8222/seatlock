import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

const TYPES = [
  ['club', 'Club'],
  ['society', 'Society'],
  ['department', 'Department'],
  ['student_council', 'Student council'],
  ['other', 'Other'],
];

// Search box for the community organizing an event. Shows matching
// communities in my university; only ones I belong to can be picked.
// If no community has exactly the typed name, offers to create it.
// value: { id, name } or null.
export default function CommunityPicker({ value, onChange }) {
  const { refreshUser } = useAuth();
  const [text, setText] = useState('');
  // forText: the text these results are for. Until the reply for the
  // current text arrives, show nothing rather than old matches.
  const [results, setResults] = useState({ forText: null, communities: [], exact: false });
  const [newType, setNewType] = useState(null); // set while choosing the new community's type
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const name = text.trim().replace(/\s+/g, ' ');

  // Search 250 ms after the last key press, not on every key.
  useEffect(() => {
    if (value) return;
    let stale = false;
    const timer = setTimeout(() => {
      api(`/communities?q=${encodeURIComponent(text)}`)
        .then((data) => !stale && setResults({ ...data, forText: text }))
        .catch((err) => !stale && setError(err.message));
    }, 250);
    return () => {
      stale = true; // an older, slower reply must not replace a newer one
      clearTimeout(timer);
    };
  }, [text, value]);

  function choose(community) {
    onChange({ id: community.id, name: community.name });
    setText('');
    setNewType(null);
    setError('');
  }

  async function create() {
    setBusy(true);
    setError('');
    try {
      const data = await api('/communities', { method: 'POST', body: { name, type: newType } });
      choose(data.community);
      refreshUser(); // my communities changed
    } catch (err) {
      // Someone made it a moment ago. If I'm in it, just pick it.
      if (err.data?.community?.isMember) choose(err.data.community);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (value) {
    return (
      <div className="field full">
        <span className="field-label">Community</span>
        <p className="picked">
          <span className="badge dark">{value.name}</span>
          <button type="button" className="link-button" onClick={() => onChange(null)}>Change</button>
        </p>
      </div>
    );
  }

  const upToDate = results.forText === text;
  const shown = upToDate ? results.communities : [];
  const canCreate = upToDate && name.length >= 2 && !results.exact;

  return (
    <div className="field full community-picker">
      <label className="field-label" htmlFor="community-search">Community</label>
      <input
        id="community-search"
        type="search"
        value={text}
        onChange={(e) => { setText(e.target.value); setNewType(null); setError(''); }}
        placeholder="Search, e.g. ACM"
        maxLength={60}
        autoComplete="off"
      />
      {error && <p className="field-error" role="alert">{error}</p>}
      <ul className="picker-results" aria-label="Matching communities">
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" disabled={!c.isMember} onClick={() => choose(c)}>
              {c.name}
              {!c.isMember && <span className="muted"> · You're not a member</span>}
            </button>
          </li>
        ))}
        {canCreate && newType === null && (
          <li>
            <button type="button" className="create" onClick={() => setNewType('club')}>
              Create "{name}"
            </button>
          </li>
        )}
      </ul>
      {canCreate && newType !== null && (
        <div className="picker-create">
          <label>
            Type of "{name}"{' '}
            <select value={newType} onChange={(e) => setNewType(e.target.value)}>
              {TYPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={create} disabled={busy}>
            {busy ? 'Creating...' : 'Create'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewType(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
