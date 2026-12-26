import { Compass } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { EmptyState, Loading } from './components/StatusMessage.jsx';
import BookingDetail from './pages/BookingDetail.jsx';
import Checkout from './pages/Checkout.jsx';
import CreateEvent from './pages/CreateEvent.jsx';
import EditEvent from './pages/EditEvent.jsx';
import EventDetail from './pages/EventDetail.jsx';
import Events from './pages/Events.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import MyBookings from './pages/MyBookings.jsx';
import MyEvents from './pages/MyEvents.jsx';
import EventDashboard from './pages/EventDashboard.jsx';
import Profile from './pages/Profile.jsx';
import Register from './pages/Register.jsx';
// Loaded only when opened: the QR scanner is large and most people never need it.
const CheckIn = lazy(() => import('./pages/CheckIn.jsx'));

// A new page starts at the top, like a normal website.
function ScrollToTop() {
  const { pathname } = useLocation();
  // Braces matter: newer browsers return a Promise from scrollTo, and
  // React would try to call whatever an effect returns as its cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <AppShell>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/events" element={<Events />} />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<ProtectedRoute role="organizer" />}>
          <Route path="/events/new" element={<CreateEvent />} />
          <Route path="/my-events" element={<MyEvents />} />
          <Route path="/my-events/:id" element={<EventDashboard />} />
          <Route path="/events/:id/edit" element={<EditEvent />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/checkout/:id" element={<Checkout />} />
          <Route path="/bookings" element={<MyBookings />} />
          <Route path="/bookings/:id" element={<BookingDetail />} />
          {/* Any logged-in user; the page and the server decide which events. */}
          <Route
            path="/check-in"
            element={
              <Suspense fallback={<Loading />}>
                <CheckIn />
              </Suspense>
            }
          />
        </Route>
        <Route
          path="*"
          element={
            <div className="page narrow">
              <EmptyState icon={Compass} title="Page not found" action={<Link to="/events" className="btn btn-primary">Browse events</Link>}>
                The page you're looking for doesn't exist or has moved.
              </EmptyState>
            </div>
          }
        />
      </Routes>
    </AppShell>
  );
}
