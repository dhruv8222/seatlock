import { ArrowLeft, CalendarX, Pencil, ScanLine, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import EligibilityBadge from '../components/EligibilityBadge.jsx';
import EventCover from '../components/EventCover.jsx';
import { Facts } from '../components/LabeledValue.jsx';
import SeatMap from '../components/SeatMap.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import UniversityMark from '../components/UniversityMark.jsx';
import UniversityPicker from '../components/UniversityPicker.jsx';
import VolunteerManager from '../components/VolunteerManager.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CATEGORY_TEXT, eligibilityText, formatClock, formatDate, formatDay, formatPrice } from '../format.js';
import { getChosenUniversity, viewerUniversity } from '../universityChoice.js';

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [chosen, setChosen] = useState(getChosenUniversity);

  useEffect(() => {
    setError('');
    api(`/events/${id}`)
      .then((data) => setEvent(data.event))
      .catch((err) => setError(err.message));
  }, [id, user?.id, chosen?.shortCode]);

  async function handleDelete() {
    if (!window.confirm('Delete this event? This cannot be undone.')) return;
    try {
      await api(`/events/${id}`, { method: 'DELETE' });
      navigate('/my-events');
    } catch (err) {
      setDeleteError(err.message);
    }
  }

  // A shared link opened by a visitor who hasn't chosen a university yet.
  if (error && !user && !chosen) return <UniversityPicker onChosen={setChosen} />;
  if (error) {
    return (
      <div className="page narrow">
        <EmptyState
          icon={CalendarX}
          title="We couldn't open this event"
          action={<Link to="/events" className="btn btn-primary">Browse events</Link>}
        >
          {error}
        </EmptyState>
      </div>
    );
  }
  if (!event) return <Loading label="Loading event..." />;

  const university = viewerUniversity(user);
  const isOwner = user?.role === 'organizer' && user.id === event.organizer?._id;
  const capacity = event.rows * event.seatsPerRow;

  return (
    <div className="page event-page">
      <div className="event-banner">
        <EventCover event={event} className="event-banner-cover">
          <div className="cover-corner">
            <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <UniversityMark university={university} size="lg" />
          </div>
        </EventCover>
      </div>

      <div className="event-layout">
        <section className="card event-main" aria-labelledby="event-title">
          {event.status !== 'published' && (
            <p className={`alert ${event.status === 'cancelled' ? 'alert-error' : 'alert-warning'}`} role="status">
              <span className="alert-text">
                {event.status === 'cancelled'
                  ? 'This event was cancelled. Seats can no longer be booked.'
                  : 'Draft: only you can see this event. Publish it from Edit event.'}
              </span>
            </p>
          )}
          <div className="button-row">
            <span className="badge dark">{CATEGORY_TEXT[event.category] ?? 'Other'}</span>
            {event.pricePaise === 0 && <span className="badge good">Free</span>}
            <EligibilityBadge event={event} user={user} />
            {event.status !== 'published' && <StatusBadge status={event.status} />}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {event.community && <span className="label">{event.community.name}</span>}
            <h1 id="event-title">{event.title}</h1>
          </div>
          {event.description && <p className="description">{event.description}</p>}
          <div className="eligibility-note">
            <span className="label">Who can register</span>
            <p>{eligibilityText(event.eligibility, university?.schools)}</p>
          </div>
        </section>

        <aside className="card-dark event-aside on-ink" aria-label="Event details">
          <Facts
            items={[
              ['Date', formatDay(event.startsAt)],
              ['Time', formatClock(event.startsAt)],
              ['Venue', event.venue, true],
              ['Price', `${formatPrice(event.pricePaise)}${event.pricePaise ? ' / seat' : ''}`],
              ['Seats', capacity],
              ['Per person', `Up to ${event.maxSeatsPerUser ?? 6} ${(event.maxSeatsPerUser ?? 6) === 1 ? 'seat' : 'seats'}`],
              ['Organized by', event.community?.name ?? event.organizer?.name, true],
              ['Registration opens', event.registrationOpensAt && formatDate(event.registrationOpensAt), true],
              ['Registration closes', event.registrationClosesAt && formatDate(event.registrationClosesAt), true],
            ]}
          />
          {isOwner && (
            <div className="owner-actions">
              <Link to={`/events/${id}/edit`} className="btn btn-primary"><Pencil size={16} aria-hidden="true" /> Edit event</Link>
              {event.status === 'published' && (
                <Link to="/check-in" className="btn btn-ghost"><ScanLine size={16} aria-hidden="true" /> Check-in</Link>
              )}
              <button type="button" className="btn btn-ghost" onClick={handleDelete}>
                <Trash2 size={16} aria-hidden="true" /> Delete
              </button>
            </div>
          )}
          <ErrorMessage>{deleteError}</ErrorMessage>
        </aside>
      </div>

      {isOwner && <VolunteerManager eventId={id} />}
      <SeatMap eventId={id} pricePaise={event.pricePaise} />
    </div>
  );
}
