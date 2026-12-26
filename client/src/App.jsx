import { lazy, Suspense } from 'react';
import { Link, Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { EmptyState, Loading } from './components/StatusMessage.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import EventList from './pages/EventList.jsx';
import EventDetail from './pages/EventDetail.jsx';
import CreateEvent from './pages/CreateEvent.jsx';
import EditEvent from './pages/EditEvent.jsx';
import MyEvents from './pages/MyEvents.jsx';
import Checkout from './pages/Checkout.jsx';
import BookingDetail from './pages/BookingDetail.jsx';
import MyBookings from './pages/MyBookings.jsx';
// Loaded only when opened: the QR scanner is large and most people never need it.
const CheckIn = lazy(() => import('./pages/CheckIn.jsx'));

export default function App() {
  return (
    <>
      <Navbar />
      <main className="container">
        <Routes>
          <Route path="/" element={<EventList />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route element={<ProtectedRoute role="organizer" />}>
            <Route path="/events/new" element={<CreateEvent />} />
            <Route path="/my-events" element={<MyEvents />} />
            <Route path="/events/:id/edit" element={<EditEvent />} />
          </Route>
          <Route element={<ProtectedRoute />}>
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
              <EmptyState
                icon="?"
                title="Page not found"
                action={<Link to="/" className="btn btn-primary">Browse events</Link>}
              >
                The page you're looking for doesn't exist or has moved.
              </EmptyState>
            }
          />
        </Routes>
      </main>
    </>
  );
}
