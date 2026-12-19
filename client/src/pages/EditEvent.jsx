import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import EventForm from '../components/EventForm.jsx';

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

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!event) return <p>Loading...</p>;

  return (
    <>
      <h1>Edit event</h1>
      <EventForm event={event} submitLabel="Save changes" onSubmit={handleUpdate} />
    </>
  );
}
