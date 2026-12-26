import { ArrowRight, CalendarX, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import Carousel from '../components/Carousel.jsx';
import EventCard, { EventCardCompact } from '../components/EventCard.jsx';
import Hero from '../components/Hero.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { TicketRow } from '../components/TicketCard.jsx';
import UniversityPicker from '../components/UniversityPicker.jsx';
import UniversityMark from '../components/UniversityMark.jsx';
import { eligibilityHint } from '../eligibilityHint.js';
import { useUpcomingEvents } from '../useEvents.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Featured: the next event with a cover image, otherwise the next event.
function featuredOf(events) {
  return events.find((e) => e.coverImageUrl) ?? events[0];
}

export default function Home() {
  const state = useUpcomingEvents();
  if (state.loading) return <Loading />;
  if (state.user) return <AppHome {...state} />;
  if (!state.university) return <UniversityPicker onChosen={state.setChosen} />;
  return <Landing {...state} />;
}

// Logged out: a full-screen hero, then a few more events.
function Landing({ university, events, error, changeUniversity }) {
  if (error) return <div className="page"><ErrorMessage>{error}</ErrorMessage></div>;
  if (!events) return <Loading label="Loading events..." />;

  if (events.length === 0) {
    return (
      <div className="page narrow">
        <EmptyState
          icon={CalendarX}
          title={`No upcoming events at ${university.name}`}
          action={<button type="button" className="btn btn-secondary" onClick={changeUniversity}>Change university</button>}
        >
          New events appear here as soon as organizers publish them.
        </EmptyState>
      </div>
    );
  }

  const featured = featuredOf(events);
  const more = events.filter((e) => e !== featured).slice(0, 6);
  return (
    <div className="page full">
      <Hero event={featured} university={university} />
      <div className="page" style={{ display: 'grid', gap: 'var(--s-8)' }}>
        <div className="section-head">
          <div>
            <span className="label">{university.name}</span>
            <h2>Coming up next</h2>
          </div>
          <button type="button" className="link-button" onClick={changeUniversity}>Change university</button>
        </div>
        {more.length > 0 && (
          <div className="event-grid">
            {more.map((event) => <EventCard key={event._id} event={event} university={university} />)}
          </div>
        )}
        <section className="card-dark cta on-ink">
          <div>
            <h2>Your seat, your ticket</h2>
            <p className="muted">Sign in to hold seats for 5 minutes, pay, and get a QR ticket.</p>
          </div>
          <div className="button-row">
            <Link to="/register" className="btn btn-primary btn-lg">Create an account</Link>
            <Link to="/events" className="btn btn-ghost btn-lg">Browse all events</Link>
          </div>
        </section>
      </div>
    </div>
  );
}

// Logged in: welcome, my upcoming tickets, this week, and events for me.
function AppHome({ user, university, events, error }) {
  const [bookings, setBookings] = useState(null);
  useEffect(() => {
    api('/bookings/mine')
      .then((data) => setBookings(data.bookings))
      .catch(() => setBookings([]));
  }, []);

  const now = Date.now();
  const tickets = (bookings ?? []).filter(
    (b) =>
      (b.status === 'confirmed' || b.status === 'pending') &&
      b.event &&
      b.event.status !== 'cancelled' &&
      new Date(b.event.startsAt) > now
  );
  const thisWeek = (events ?? []).filter((e) => new Date(e.startsAt) - now < WEEK_MS);
  const forYou = (events ?? []).filter((e) => eligibilityHint(e, user)?.ok).slice(0, 6);
  const firstName = user.name.split(' ')[0];

  return (
    <div className="page" style={{ display: 'grid', gap: 'var(--s-10)' }}>
      <header className="welcome">
        <Avatar name={user.name} size="lg" />
        <div>
          <span className="label">Welcome back</span>
          <h1>{firstName}</h1>
        </div>
        <UniversityMark university={university} size="lg" />
      </header>

      <ErrorMessage>{error}</ErrorMessage>

      {bookings === null ? (
        <div className="skeleton" style={{ height: 150 }} aria-hidden="true" />
      ) : tickets.length > 0 ? (
        <Carousel title="Your upcoming tickets" action={<Link to="/bookings" className="btn btn-ghost btn-sm">All tickets</Link>}>
          {tickets.map((booking) => <TicketRow key={booking.id} booking={booking} dark />)}
        </Carousel>
      ) : (
        <section className="card-dark cta on-ink">
          <div>
            <span className="label">Your upcoming tickets</span>
            <h2>No tickets yet</h2>
            <p className="muted">Book a seat and your ticket shows up here.</p>
          </div>
          <Link to="/events" className="btn btn-primary btn-lg"><Ticket size={20} aria-hidden="true" /> Find an event</Link>
        </section>
      )}

      {!events && !error && <Loading label="Loading events..." />}

      {thisWeek.length > 0 && (
        <Carousel title="Happening this week" action={<Link to="/events" className="btn btn-ghost btn-sm">See all</Link>}>
          {thisWeek.map((event) => <EventCardCompact key={event._id} event={event} />)}
        </Carousel>
      )}

      {events && (
        <section style={{ display: 'grid', gap: 'var(--s-4)' }} aria-labelledby="for-you">
          <div className="section-head">
            <h2 id="for-you">For you</h2>
            <Link to="/events" className="btn btn-ghost btn-sm">All events <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          {forYou.length > 0 ? (
            <div className="event-grid">
              {forYou.map((event) => <EventCard key={event._id} event={event} user={user} university={university} />)}
            </div>
          ) : (
            <EmptyState icon={CalendarX} title="Nothing open to you right now">
              Events you can register for will appear here. Browse all events to see what's on.
            </EmptyState>
          )}
        </section>
      )}
    </div>
  );
}
