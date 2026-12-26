import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import SeatMap from '../components/SeatMap.jsx';
import VolunteerManager from '../components/VolunteerManager.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import UniversityPicker from '../components/UniversityPicker.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CATEGORY_TEXT, formatDate, formatPrice, OPEN_TO_TEXT } from '../format.js';
import { getChosenUniversity } from '../universityChoice.js';

// "Students only · Year 1, 2 · School of Law" in plain words.
function eligibilityText(eligibility, schools = []) {
  if (!eligibility) return OPEN_TO_TEXT.all;
  const parts = [OPEN_TO_TEXT[eligibility.openTo] ?? OPEN_TO_TEXT.all];
  if (eligibility.years?.length) parts.push(`Year ${eligibility.years.join(', ')}`);
  if (eligibility.schools?.length) {
    const names = eligibility.schools.map((code) => schools.find((s) => s.code === code)?.name ?? code);
    parts.push(names.join(', '));
  }
  return parts.join(' · ');
}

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
      navigate('/');
    } catch (err) {
      setDeleteError(err.message);
    }
  }

  // A shared link opened by a visitor who hasn't chosen a university yet.
  if (error && !user && !chosen) return <UniversityPicker onChosen={setChosen} />;
  if (error) {
    return (
      <EmptyState
        icon="?"
        title="We couldn't open this event"
        action={<Link to="/" className="btn btn-primary">Browse events</Link>}
      >
        {error}
      </EmptyState>
    );
  }
  if (!event) return <Loading label="Loading event..." />;

  const isOwner = user?.role === 'organizer' && user.id === event.organizer?._id;

  return (
    <>
      <section className="card event-details">
        {event.status !== 'published' && (
          <p className={`alert ${event.status === 'cancelled' ? 'alert-error' : 'alert-warning'}`} role="status">
            {event.status === 'cancelled'
              ? 'This event was cancelled. Seats can no longer be booked.'
              : 'Draft: only you can see this event. Publish it from Edit event.'}
          </p>
        )}
        <h1>{event.title}</h1>
        <ul className="facts">
          <li><span aria-hidden="true">📅</span> <strong>{formatDate(event.startsAt)}</strong></li>
          <li><span aria-hidden="true">📍</span> {event.venue}</li>
          <li>
            <span aria-hidden="true">🎟</span> <strong>{formatPrice(event.pricePaise)}</strong> per seat ·{' '}
            {event.rows * event.seatsPerRow} seats
          </li>
        </ul>
        <ul className="facts">
          <li>{CATEGORY_TEXT[event.category] ?? 'Other'}</li>
          <li>Open to: {eligibilityText(event.eligibility, user?.university?.schools)}</li>
          {event.registrationOpensAt && <li>Registration opens {formatDate(event.registrationOpensAt)}</li>}
          {event.registrationClosesAt && <li>Registration closes {formatDate(event.registrationClosesAt)}</li>}
        </ul>
        {event.description && <p className="description">{event.description}</p>}
        <p className="muted">
          Organized by {event.community?.name ?? event.organizer?.name ?? 'Unknown'}
          {event.community && event.organizer?.name && ` (${event.organizer.name})`}
        </p>

        {isOwner && (
          <div className="owner-actions">
            <Link to={`/events/${id}/edit`} className="btn btn-secondary">Edit event</Link>
            <button type="button" className="btn btn-danger" onClick={handleDelete}>Delete event</button>
          </div>
        )}
        {deleteError && <div className="after-ticket"><ErrorMessage>{deleteError}</ErrorMessage></div>}
      </section>

      {isOwner && <VolunteerManager eventId={id} />}
      <SeatMap eventId={id} pricePaise={event.pricePaise} />
    </>
  );
}
