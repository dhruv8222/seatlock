import { Lock } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { EmptyState, Loading } from './StatusMessage.jsx';

// This only improves the user experience. The real check is on the server.
export default function ProtectedRoute({ role }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading />;
  if (!user) {
    // After login, come back here.
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (role && user.role !== role) {
    return (
      <div className="page narrow">
        <EmptyState
          icon={Lock}
          title="You don't have access to this page"
          action={<Link to="/" className="btn btn-primary">Go home</Link>}
        >
          This page is only for {role}s.
        </EmptyState>
      </div>
    );
  }
  return <Outlet />;
}
