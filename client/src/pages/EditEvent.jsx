import { CalendarX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import EventForm from '../components/EventForm.jsx';
import { EmptyState, Loading } from '../components/StatusMessage.jsx';

export default function EditEvent() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/events/${id}`)
      .then((data) => setEvent(data.event))
      .catch((err) => setError(err.message));
  }, [id]);

  async function handleUpdate(values) {
    await api(`/events/${id}`, { method: 'PUT', body: values });
    navigate(`/events/${id}`);
  }

  if (error) {
    return (
      <div className="page narrow">
        <EmptyState icon={CalendarX} title="We couldn't open this event" action={<Link to="/my-events" className="btn btn-primary">My events</Link>}>
          {error}
        </EmptyState>
      </div>
    );
  }
  if (!event) return <Loading label="Loading event..." />;

  return (
    <div className="page narrow" style={{ display: 'grid', gap: 'var(--s-6)' }}>
      <header style={{ display: 'grid', gap: 6 }}>
        <span className="label">Edit event</span>
        <h1>{event.title}</h1>
      </header>
      <EventForm event={event} onSubmit={handleUpdate} />
    </div>
  );
}
