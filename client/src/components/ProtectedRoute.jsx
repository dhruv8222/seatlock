import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

// This only improves the user experience. The real check is on the server.
export default function ProtectedRoute({ role }) {
  const { user, loading } = useAuth();

  if (loading) return <p>Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <p>You do not have access to this page.</p>;
  return <Outlet />;
}
