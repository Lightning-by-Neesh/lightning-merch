import { useLayoutEffect, useRef, useState } from 'react';
import { spaceHasPassed, spaceRegistrationUrl, spaces } from '../lib/spaces.js';

export default function Spaces() {
  const now = Date.now();
  const schedule = spaces.filter(space => !space.tentative || !spaceHasPassed(space, now));
  const next = schedule.findIndex(space => !spaceHasPassed(space, now));
  const initial = next < 0 ? schedule.length - 1 : next;
  const [selection, setSelection] = useState(() => schedule[initial].id);
  const index = schedule.findIndex(space => space.id === selection);
  const selected = index < 0 ? initial : index;
  const title = useRef();
  const details = useRef();
  const swipe = useRef();
  const lastWheel = useRef(0);
  const space = schedule[selected];
  const titleOnly = space.startsAt.length === 7;
  const past = next < 0 || selected < next;

  const orbits = schedule.map((event, index) => {
    const offset = index - selected;
    return { event, index, props: {
      style: { '--orbit-offset': offset, '--orbit-distance': Math.abs(offset) },
      'data-past': offset < 0,
      'data-preview': offset !== 0 && offset >= -2 && offset <= 3,
      'data-current': offset === 0,
      'data-offset': offset
    } };
  });
  const registrationUrl = spaceRegistrationUrl(space, now);
  const isNext = !past && !space.tentative && selected === next;
  const metadata = [
    [space.distance, 'M13 2 4 14h7l-1 8 9-12h-7z'],
    [space.time, 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'],
    [space.location, 'M12 21S5 14 5 9a7 7 0 0 1 14 0c0 5-7 12-7 12Zm2.5-12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z'],
    [space.category]
  ].filter(([value]) => value);

  useLayoutEffect(() => {
    const panel = details.current;
    function fitDetails() {
      const { clientWidth: width, clientHeight: height } = panel;
      if (!width || !height) return;
      // Keep the corners inside the clear center, away from the moving metal edge.
      const safeRadius = width * .58;
      const contentRadius = Math.hypot(width, height) / 2;
      panel.style.setProperty('--space-content-scale', Math.min(1, safeRadius / contentRadius));
    }
    fitDetails();
    const observer = new ResizeObserver(fitDetails);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [space.id]);

  function select(index) {
    const target = Math.max(0, Math.min(schedule.length - 1, index));
    if (selected === target) return;
    setSelection(schedule[target].id);
  }

  return <div className="spaces-timeline" role="group" aria-label="space timeline"
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      select(selected + (event.key === 'ArrowLeft' ? -1 : 1));
    }}
    onPointerDown={event => {
      if (event.target.closest('button, a, details') || !event.isPrimary) return;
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
    <div className="space-orbits space-orbits-visual" aria-hidden="true">
      {orbits.map(({ event, props }) => (
        <span key={event.id} className="space-orbit" {...props}>
          <span className="space-orbit-shape" data-month-only={event.startsAt.length === 7}>{event.date}</span>
        </span>
      ))}
      {selected === schedule.length - 1 && [1, 2].map(offset => (
        <span key={offset} className="space-orbit space-orbit-future" data-preview="true" aria-hidden="true"
          style={{ '--orbit-offset': offset, '--orbit-distance': offset }}>
          <span className="space-orbit-shape" />
        </span>
      ))}
    </div>
    <div className="space-orbits space-orbits-controls">
      {orbits.filter(({ props }) => props['data-preview']).map(({ event, index, props }) => (
        <button key={event.id} type="button" className="space-orbit space-orbit-hit" {...props}
          aria-label={event.name === event.date ? event.name : event.name + ' on ' + event.date}
          onClick={() => {
            select(index);
            title.current.focus({ preventScroll: true });
          }} />
      ))}
    </div>
    <div className="space-orbit-details" ref={details}>
      <div aria-live="polite">
        <div className="space-event" data-month-only={space.startsAt.length === 7} key={space.id}>
          {!titleOnly && <p className="space-event-status" data-past={past} data-next={isNext}>
            {past ? 'past space' : space.tentative ? 'tentative' : selected === next ? 'next space' : 'upcoming'}
          </p>}
          {space.date !== space.name && <time className="space-event-date" dateTime={space.startsAt}>{space.date}</time>}
          <h2 className="space-event-name">{space.name}</h2>
          {metadata.length > 0 && <ul className="space-event-stats">
            {metadata.map(([value, icon]) => <li key={value}>
              {icon && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={icon} /></svg>}
              {value}
            </li>)}
          </ul>}
          {space.note && <p className="space-event-note">{space.note}</p>}
        </div>
      </div>
      {!titleOnly && <div className="space-event-actions">
        {registrationUrl && <a className="space-link space-reserve space-reserve-primary" href={registrationUrl}>register</a>}
        {past && space.sourceUrl && <a className="space-link space-reserve" href={space.sourceUrl}>
          {space.category === 'Archive feature' ? 'read the feature' : space.category ? 'read about this event' : 'read about this run'}
        </a>}
        {((!past && !registrationUrl) || next < 0) &&
          <a className="space-link space-reserve" href="https://www.instagram.com/lightningbyneesh/">follow for the next run</a>}
        <details className="space-more" key={space.id}>
          <summary>read more</summary>
          <div className="space-more-copy" data-month-only={space.startsAt.length === 7}>
            <h3>{space.name}</h3>
            {metadata.map(([value]) => <p key={value}>{value}</p>)}
            {space.note && <p>{space.note}</p>}
          </div>
        </details>
      </div>}
    </div>
    {past && next >= 0 && <div className="space-below">
      <button type="button" className="space-link space-return" onClick={() => {
        select(next);
        title.current.focus({ preventScroll: true });
      }}>back to next space</button>
    </div>}
  </div>;
}
