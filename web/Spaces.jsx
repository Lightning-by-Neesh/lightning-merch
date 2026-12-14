import { useRef, useState } from 'react';
import { spaceRegistrationUrl, spaces } from '../lib/spaces.js';

export default function Spaces() {
  const now = Date.now();
  const next = spaces.findIndex(space => Date.parse(space.startsAt) > now);
  const [selected, setSelected] = useState(() => next < 0 ? spaces.length - 1 : next);
  const title = useRef();
  const swipe = useRef();
  const lastWheel = useRef(0);
  const space = spaces[selected];
  const past = next < 0 || selected < next;

  const registrationUrl = spaceRegistrationUrl(space, now);

  function select(index) {
    const target = Math.max(0, Math.min(spaces.length - 1, index));
    if (selected === target) return;
    setSelected(target);
  }

  return <div className="spaces-timeline" role="group" aria-label="space timeline"
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      select(selected + (event.key === 'ArrowLeft' ? -1 : 1));
    }}
    onPointerDown={event => {
      if (event.target.closest('button, a') || !event.isPrimary) return;
      swipe.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerUp={event => {
      if (!swipe.current) return;
      const dx = event.clientX - swipe.current.x;
      const dy = event.clientY - swipe.current.y;
      swipe.current = null;
      if (Math.abs(dx) > Math.max(45, Math.abs(dy))) select(selected + (dx < 0 ? 1 : -1));
    }}
    onPointerCancel={() => { swipe.current = null; }}
    onWheel={event => {
      if (Math.abs(event.deltaX) < 16 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      const now = performance.now();
      if (now - lastWheel.current < 330) return;
      lastWheel.current = now;
      select(selected + Math.sign(event.deltaX));
    }}>
    <h1 id="spaces-title" className="sr-only" tabIndex="-1" ref={title}>spaces</h1>
    <div className="space-orbits">
      {spaces.map((event, index) => {
        const offset = index - selected;
        const distance = Math.abs(offset);
        const adjacent = distance === 1;
        return <button key={event.id} type="button" className="space-orbit"
          style={{ '--orbit-offset': offset, '--orbit-distance': distance }}
          data-past={offset < 0} data-preview={offset !== 0 && offset >= -2 && offset <= 3} data-current={offset === 0}
          disabled={!adjacent} aria-hidden={!adjacent} aria-label={event.name + ' on ' + event.date}
          onClick={() => {
            select(index);
            title.current.focus({ preventScroll: true });
          }}>
          <span className="space-orbit-shape" aria-hidden="true">{event.date}</span>
        </button>;
      })}
    </div>
    <div className="space-orbit-details">
      <div aria-live="polite">
        <div className="space-event" key={space.id}>
          <p className="space-event-status" data-past={past}>{past ? 'past space' : selected === next ? 'next space' : 'upcoming'}</p>
          <time className="space-event-date" dateTime={space.startsAt}>{space.date}</time>
          <h2 className="space-event-name">{space.name}</h2>
          <p className="space-event-stats">
            {[space.distance, space.time, space.location].filter(Boolean).map(detail => <span key={detail}>{detail}</span>)}
          </p>
        </div>
      </div>
      <div className="space-event-actions">
        {registrationUrl && <a className="space-link space-reserve" href={registrationUrl}>reserve spot</a>}
        {past && space.sourceUrl && <a className="space-link space-reserve" href={space.sourceUrl}>read about this run</a>}
        {past && next >= 0 && <button type="button" className="space-link space-reserve" onClick={() => {
          select(next);
          title.current.focus({ preventScroll: true });
        }}>back to next space</button>}
        {((!past && !registrationUrl) || next < 0) &&
          <a className="space-link space-reserve" href="https://www.instagram.com/lightningbyneesh/">follow for the next run</a>}
      </div>
    </div>
  </div>;
}
