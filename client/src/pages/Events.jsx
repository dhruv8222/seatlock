import { SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import CategoryPills from '../components/CategoryPills.jsx';
import DateStrip from '../components/DateStrip.jsx';
import EventCard from '../components/EventCard.jsx';
import { EmptyState, ErrorMessage } from '../components/StatusMessage.jsx';
import UniversityPicker from '../components/UniversityPicker.jsx';
import UniversityMark from '../components/UniversityMark.jsx';
import { dayKey } from '../format.js';
import { useUpcomingEvents } from '../useEvents.js';

// Browse every upcoming event, filtered by category and day (in the browser).
export default function Events() {
  const { user, loading, university, events, error, setChosen, changeUniversity } = useUpcomingEvents();
  const [category, setCategory] = useState('');
  const [day, setDay] = useState('');

  const categories = useMemo(() => [...new Set((events ?? []).map((e) => e.category ?? 'other'))], [events]);
  const eventDays = useMemo(() => new Set((events ?? []).map((e) => dayKey(e.startsAt))), [events]);
  const shown = (events ?? []).filter(
    (e) => (!category || (e.category ?? 'other') === category) && (!day || dayKey(e.startsAt) === day)
  );

  if (!loading && !university) return <UniversityPicker onChosen={setChosen} />;

  return (
    <div className="page" style={{ display: 'grid', gap: 'var(--s-6)' }}>
      <header className="welcome">
        {user && <Avatar name={user.name} size="lg" />}
        <div>
          <span className="label">{user ? `Welcome back, ${user.name.split(' ')[0]}` : university?.name}</span>
          <h1>{user ? 'Events' : 'What\u2019s on'}</h1>
          {!user && university && (
            <button type="button" className="link-button" onClick={changeUniversity}>Change university</button>
          )}
        </div>
        <UniversityMark university={university} size="lg" />
      </header>

      <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
        <CategoryPills categories={categories} value={category} onChange={setCategory} />
        <DateStrip value={day} onChange={setDay} eventDays={eventDays} />
      </div>

      <ErrorMessage>{error}</ErrorMessage>
      {!events && !error && (
        <div className="event-grid" aria-hidden="true">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 340 }} />)}
        </div>
      )}

      {events && events.length === 0 && (
        <EmptyState title="No upcoming events yet">New events appear here as soon as organizers publish them.</EmptyState>
      )}
      {events && events.length > 0 && shown.length === 0 && (
        <EmptyState
          icon={SearchX}
          title="Nothing matches"
          action={<button type="button" className="btn btn-secondary" onClick={() => { setCategory(''); setDay(''); }}>Clear filters</button>}
        >
          No events in this category on this day. Try another day or category.
        </EmptyState>
      )}
      {shown.length > 0 && (
        <>
          <p className="muted" role="status">{shown.length} {shown.length === 1 ? 'event' : 'events'}</p>
          <div className="event-grid">
            {shown.map((event) => <EventCard key={event._id} event={event} user={user} university={university} />)}
          </div>
        </>
      )}
    </div>
  );
}
