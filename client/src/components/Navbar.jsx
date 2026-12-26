import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await logout();
      navigate('/');
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <header className="site-header">
      <nav className={`nav container ${user ? 'signed-in' : ''}`} aria-label="Main">
        <Link to="/" className="logo">
          <span className="logo-mark" aria-hidden="true">SL</span>
          <span className="logo-text">SeatLock</span>
        </Link>

        <div className="nav-links">
          {/* NavLink adds the "active" class to the current page's link. */}
          <NavLink to="/" end>Events</NavLink>
          {user && <NavLink to="/bookings">My bookings</NavLink>}
          {user?.role === 'organizer' && <NavLink to="/my-events">My events</NavLink>}
          {user?.role === 'organizer' && <NavLink to="/events/new">Create event</NavLink>}
          {(user?.role === 'organizer' || user?.role === 'volunteer') && (
            <NavLink to="/check-in">Check-in</NavLink>
          )}
        </div>

        <div className="nav-user">
          {!loading && !user && (
            <>
              <Link to="/login" className="btn btn-secondary btn-sm">Log in</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Sign up</Link>
            </>
          )}
          {user && (
            <>
              <span className="user-name" title={user.name}>{user.name}</span>
              <span className="role-tag">{user.role}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Log out
              </button>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
