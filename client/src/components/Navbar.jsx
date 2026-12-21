import { Link, useNavigate } from 'react-router-dom';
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
    <nav>
      <Link to="/" className="brand">SeatLock</Link>
      {!loading && !user && (
        <>
          <Link to="/login">Log in</Link>
          <Link to="/register">Sign up</Link>
        </>
      )}
      {user && (
        <>
          <Link to="/bookings">My bookings</Link>
          {user.role === 'organizer' && <Link to="/events/new">Create event</Link>}
          <span>{user.name}</span>
          <button type="button" onClick={handleLogout}>Log out</button>
        </>
      )}
    </nav>
  );
}
