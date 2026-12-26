import { LayoutDashboard, LogOut, Plus, ScanLine, Ticket } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import { Facts } from '../components/LabeledValue.jsx';
import UniversityMark from '../components/UniversityMark.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLE_TYPE_TEXT } from '../format.js';

// Read-only for now: there is no API to edit a profile yet (stage 7C).
export default function Profile() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const school = user.university?.schools?.find((s) => s.code === user.school)?.name;

  async function handleLogout() {
    try {
      await logout();
      navigate('/');
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="page narrow" style={{ display: 'grid', gap: 'var(--s-6)' }}>
      <section className="card-dark profile-head on-ink">
        <Avatar name={user.name} size="lg" />
        <div style={{ minWidth: 0 }}>
          <h1>{user.name}</h1>
          <p className="muted">{user.email}</p>
        </div>
        <span className="badge dark role">{user.role}</span>
      </section>

      <section className="card" aria-labelledby="about-heading" style={{ display: 'grid', gap: 'var(--s-5)' }}>
        <div className="section-head">
          <h2 id="about-heading">About you</h2>
          <UniversityMark university={user.university} />
        </div>
        <Facts
          items={[
            ['University', user.university?.name, true],
            ['Role', ROLE_TYPE_TEXT[user.roleType] ?? 'Not set'],
            ['Year', user.roleType === 'student' ? (user.year ? `Year ${user.year}` : 'Not set') : null],
            ['School or department', school ?? 'Not set', true],
          ]}
        />
        {user.communities?.length > 0 && (
          <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
            <span className="label">Communities</span>
            <div className="chips">
              {user.communities.map((c) => <span key={c.id} className="badge">{c.name}</span>)}
            </div>
          </div>
        )}
      </section>

      <nav className="card link-list" aria-label="Your pages">
        <Link to="/bookings"><Ticket aria-hidden="true" /> My tickets</Link>
        {user.role === 'organizer' && <Link to="/my-events"><LayoutDashboard aria-hidden="true" /> My events</Link>}
        {user.role === 'organizer' && <Link to="/events/new"><Plus aria-hidden="true" /> Create event</Link>}
        {(user.role === 'organizer' || user.role === 'volunteer') && <Link to="/check-in"><ScanLine aria-hidden="true" /> Check-in</Link>}
      </nav>

      <button type="button" className="btn btn-secondary btn-lg" onClick={handleLogout}>
        <LogOut size={18} aria-hidden="true" /> Log out
      </button>
    </div>
  );
}
