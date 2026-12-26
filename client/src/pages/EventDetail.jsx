import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import SeatMap from '../components/SeatMap.jsx';
import VolunteerManager from '../components/VolunteerManager.jsx';
import { EmptyState, ErrorMessage, Loading } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatDate, formatPrice } from '../format.js';

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    api(`/events/${id}`)
      .then((data) => setEvent(data.event))
      .catch((err) => setError(err.message));
  }, [id]);

  async function handleDelete() {
    if (!window.confirm('Delete this event? This cannot be undone.')) return;
    try {
      await api(`/events/${id}`, { method: 'DELETE' });
      navigate('/');
    } catch (err) {
      setDeleteError(err.message);
    }
  }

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
        <h1>{event.title}</h1>
        <ul className="facts">
          <li><span aria-hidden="true">📅</span> <strong>{formatDate(event.startsAt)}</strong></li>
          <li><span aria-hidden="true">📍</span> {event.venue}</li>
          <li>
            <span aria-hidden="true">🎟</span> <strong>{formatPrice(event.pricePaise)}</strong> per seat ·{' '}
            {event.rows * event.seatsPerRow} seats
          </li>
        </ul>
        {event.description && <p className="description">{event.description}</p>}
        <p className="muted">Organized by {event.organizer?.name ?? 'Unknown'}</p>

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
