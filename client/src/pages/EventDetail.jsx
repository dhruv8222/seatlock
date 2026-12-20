import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import SeatMap from '../components/SeatMap.jsx';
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

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!event) return <p>Loading...</p>;

  const isOwner = user?.role === 'organizer' && user.id === event.organizer?._id;

  return (
    <>
      <h1>{event.title}</h1>
      <p>{formatDate(event.startsAt)} · {event.venue}</p>
      <p>{formatPrice(event.pricePaise)} per seat · {event.rows * event.seatsPerRow} seats</p>
      <p className="description">{event.description}</p>
      <p>Organized by {event.organizer?.name ?? 'Unknown'}</p>
      {isOwner && (
        <div className="actions">
          <Link to={`/events/${id}/edit`}>Edit</Link>
          <button type="button" className="danger" onClick={handleDelete}>Delete</button>
        </div>
      )}
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <SeatMap eventId={id} />
    </>
  );
}
