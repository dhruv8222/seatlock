import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import EventForm from '../components/EventForm.jsx';
import { ErrorMessage, Loading } from '../components/StatusMessage.jsx';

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

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!event) return <Loading label="Loading event..." />;

  return (
    <div className="narrow">
      <div className="page-header">
        <h1>Edit event</h1>
        <p>Changing rows or seats per row is blocked while seats are held or booked.</p>
      </div>
      <EventForm event={event} submitLabel="Save changes" onSubmit={handleUpdate} />
    </div>
  );
}
