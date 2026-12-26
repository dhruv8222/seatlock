import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CATEGORY_TEXT, formatClock, formatDay } from '../format.js';
import EventCover from './EventCover.jsx';
import { Facts } from './LabeledValue.jsx';
import UniversityMark from './UniversityMark.jsx';

// Full-height landing banner for the featured event.
export default function Hero({ event, university }) {
  return (
    <section className="hero on-ink" aria-labelledby="hero-title">
      <EventCover event={event} className="hero-cover" />
      <div className="hero-shade" aria-hidden="true" />
      <div className="hero-content">
        <div className="hero-top">
          <span className="badge glass">Featured · {CATEGORY_TEXT[event.category] ?? 'Other'}</span>
          <UniversityMark university={university} size="lg" />
        </div>
        <div className="hero-text">
          {event.community && <p className="hero-community">{event.community.name}</p>}
          <h1 id="hero-title" className="hero-title">{event.title}</h1>
          <Facts
            className="hero-facts"
            items={[
              ['Date', formatDay(event.startsAt)],
              ['Time', formatClock(event.startsAt)],
              ['Venue', event.venue],
            ]}
          />
          {event.description && <p className="hero-description">{event.description}</p>}
          <div className="button-row">
            <Link to={`/events/${event._id}`} className="btn btn-primary btn-lg">
              View event <ArrowRight size={20} aria-hidden="true" />
            </Link>
            <Link to="/events" className="btn btn-ghost btn-lg">All events</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
