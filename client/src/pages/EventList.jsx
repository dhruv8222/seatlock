import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import UniversityPicker from '../components/UniversityPicker.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CATEGORY_TEXT, formatDate, formatPrice } from '../format.js';
import { forgetUniversity, getChosenUniversity } from '../universityChoice.js';

function DateTag({ isoDate }) {
  const date = new Date(isoDate);
  return (
    <div className="date-tag" aria-hidden="true">
      <span className="day">{date.getDate()}</span>
      <span className="month">{date.toLocaleString('en-IN', { month: 'short' })}</span>
    </div>
  );
}

export default function EventList() {
  const { user, loading } = useAuth();
  const [chosen, setChosen] = useState(getChosenUniversity);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const university = user?.university ?? chosen;

  useEffect(() => {
    if (loading || !university) return;
    setEvents(null);
    setError('');
    api('/events')
      .then((data) => setEvents(data.events))
      .catch((err) => {
        // The saved choice no longer exists on the server: ask again.
        if (err.data?.reason === 'no_university') {
          forgetUniversity();
          setChosen(null);
        } else {
          setError(err.message);
        }
      });
  }, [loading, user?.id, university?.shortCode]);

  if (loading) return <Loading />;
  // Logged-out visitors choose a university first.
  if (!university) return <UniversityPicker onChosen={setChosen} />;

  function changeUniversity() {
    forgetUniversity();
    setChosen(null);
  }

  return (
    <>
      <div className="page-header">
        <h1>Upcoming events at {university.name}</h1>
        <p>
          Pick an event, choose your seats and book in a few taps.
          {!user && (
            <>
              {' '}
              <button type="button" className="link-button" onClick={changeUniversity}>
                Change university
              </button>
            </>
          )}
        </p>
      </div>

      <ErrorMessage>{error}</ErrorMessage>
      {!events && !error && <Loading label="Loading events..." />}

      {events?.length === 0 && (
        <EmptyState icon="🎟" title="No upcoming events yet">
          Check back soon. New events appear here as soon as organizers publish them.
        </EmptyState>
      )}

      {events?.length > 0 && (
        <ul className="event-grid">
          {events.map((event) => (
            <li key={event._id}>
              <article className="card event-card">
                <div className="event-card-top">
                  <DateTag isoDate={event.startsAt} />
                  <div>
                    <h2>{event.title}</h2>
                    <p className="event-meta">{formatDate(event.startsAt)}</p>
                    <p className="event-meta">{event.venue}</p>
                    <p className="event-meta">
                      {CATEGORY_TEXT[event.category] ?? 'Other'}
                      {event.community && ` · ${event.community.name}`}
                    </p>
                  </div>
                </div>
                <div className="event-card-bottom">
                  <span className="price">
                    {formatPrice(event.pricePaise)} {event.pricePaise > 0 && <small>/ seat</small>}
                  </span>
                  <Link
                    to={`/events/${event._id}`}
                    className="btn btn-primary btn-sm"
                    aria-label={`Book seats for ${event.title}`}
                  >
                    Book seats
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
