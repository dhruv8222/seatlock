import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import EventForm from '../components/EventForm.jsx';

export default function CreateEvent() {
  const navigate = useNavigate();

  async function handleCreate(values) {
    const data = await api('/events', { method: 'POST', body: values });
    navigate(`/events/${data.event._id}`);
  }

  return (
    <>
      <h1>Create event</h1>
      <EventForm submitLabel="Create event" onSubmit={handleCreate} />
    </>
  );
}
