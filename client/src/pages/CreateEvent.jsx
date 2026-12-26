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
    <div className="page narrow" style={{ display: 'grid', gap: 'var(--s-6)' }}>
      <header style={{ display: 'grid', gap: 6 }}>
        <span className="label">New event</span>
        <h1>Create event</h1>
      </header>
      <EventForm onSubmit={handleCreate} />
    </div>
  );
}
