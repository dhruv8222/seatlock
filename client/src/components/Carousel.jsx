import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useRef } from 'react';

// A row that scrolls sideways and snaps to each card. Phones swipe; on a
// laptop the arrow buttons scroll by most of a screen. The track can be
// focused and scrolled with the arrow keys too.
export default function Carousel({ title, action, children }) {
  const track = useRef(null);
  const headingId = useId();

  function scroll(direction) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.current.scrollBy({ left: direction * track.current.clientWidth * 0.85, behavior: reduce ? 'auto' : 'smooth' });
  }

  return (
    <section className="carousel" aria-labelledby={headingId}>
      <div className="carousel-head">
        <h2 id={headingId}>{title}</h2>
        <div className="button-row">
          {action}
          <div className="carousel-nav">
            <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => scroll(-1)} aria-label={`Scroll ${title} back`}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => scroll(1)} aria-label={`Scroll ${title} forward`}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <div className="carousel-track" ref={track} tabIndex={0} role="group" aria-labelledby={headingId}>
        {children}
      </div>
    </section>
  );
}
