import { useLayoutEffect, useRef, useState } from 'react';
import { paceGroups, spaces } from '../lib/spaces.js';

const passStorageKey = 'bolt-space-passes';

function readPasses() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(passStorageKey));
    return Object.fromEntries(spaces.flatMap(({ id }) =>
      typeof saved?.[id] === 'string' && /^BOLT-\d+$/.test(saved[id]) ? [[id, saved[id]]] : []));
  } catch {
    return {};
  }
}

function SpacePass({ space, pass, close, save }) {
  const modal = useRef();
  const request = useRef();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const surface = modal.current;
    surface.showModal();
    return () => surface.close();
  }, []);

  useLayoutEffect(() => {
    if (pass && !busy) modal.current.querySelector('.space-pass-close')?.focus();
  }, [pass, busy]);

  async function reserve(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const fields = new FormData(event.currentTarget);
    const form = {
      spaceId: space.id, name: fields.get('name').trim(), pace: fields.get('pace'),
      consentGiven: fields.has('consent'), company: fields.get('company')
    };
    const fingerprint = JSON.stringify(form);
    if (request.current?.fingerprint !== fingerprint) {
      request.current = { fingerprint, id: crypto.randomUUID() };
    }

    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/space-passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ ...form, requestId: request.current.id })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.passCode) {
        throw new Error(result?.error || 'We could not confirm your pass. Please try again.');
      }
      save(space.id, result.passCode);
    } catch (failure) {
      setError(failure.name === 'Error' ? failure.message : 'We could not confirm your pass. Please try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function dismiss(event) {
    event.preventDefault();
    if (!inFlight.current) close();
  }

  return <dialog className="space-pass" ref={modal} aria-labelledby="space-pass-title" onCancel={dismiss}
    onClick={event => { if (event.target === event.currentTarget) dismiss(event); }}>
    <div className="space-pass-inner">
      <button type="button" className="space-link space-pass-close" onClick={dismiss} disabled={busy}>close <span aria-hidden="true">×</span></button>
      <h2 id="space-pass-title">{space.name.toLowerCase()}</h2>
      <p className="space-pass-date">{space.date} · {space.distance} · {space.time} · {space.location.toLowerCase()}</p>
      {pass ? <p className="pass-confirmed" role="status">space pass confirmed <strong>{pass}</strong></p> :
        <form onSubmit={reserve}>
          <fieldset disabled={busy}>
            <label htmlFor="runner-name">runner name</label>
            <input id="runner-name" name="name" minLength={2} maxLength={120} autoComplete="name" autoFocus required />
            <label htmlFor="runner-pace">pace pack</label>
            <select id="runner-pace" name="pace" defaultValue="05:15">
              {paceGroups.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input name="company" hidden tabIndex={-1} autoComplete="off" />
            <label className="space-consent">
              <input type="checkbox" name="consent" required />
              <span>I agree to Lightning saving my name and pace for this run, and I have a parent or guardian’s permission if I’m under 18.</span>
            </label>
            <a className="space-privacy" href="/info/privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a>
            <button className="bolt-pill" type="submit">{busy ? 'reserving…' : 'confirm space pass'}</button>
          </fieldset>
          {error && <p role="alert" className="space-pass-error">{error}</p>}
        </form>}
    </div>
  </dialog>;
}

export default function Spaces({ active, onPulse }) {
  const next = spaces.findIndex(space => Date.parse(space.startsAt) > Date.now());
  const [selected, setSelected] = useState(() => next < 0 ? spaces.length - 1 : next);
  const [showPass, setShowPass] = useState(false);
  const [passes, setPasses] = useState(readPasses);
  const swipe = useRef();
  const lastWheel = useRef(0);
  const space = spaces[selected];
  const past = next < 0 || selected < next;

  useLayoutEffect(() => {
    if (!active) setShowPass(false);
  }, [active]);

  function select(index) {
    const target = Math.max(0, Math.min(spaces.length - 1, index));
    if (selected === target) return;
    setSelected(target);
    onPulse();
  }

  function savePass(id, pass) {
    const saved = { ...passes, [id]: pass };
    setPasses(saved);
    try {
      sessionStorage.setItem(passStorageKey, JSON.stringify(saved));
    } catch {
      // The pass remains visible when the browser blocks session storage.
    }
  }

  return <div className="spaces-timeline" role="group" aria-label="space timeline"
    onKeyDown={event => {
      if (showPass || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      select(selected + (event.key === 'ArrowLeft' ? -1 : 1));
    }}
    onPointerDown={event => {
      if (event.target.closest('button, a, dialog') || !event.isPrimary) return;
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
      if (showPass || Math.abs(event.deltaX) < 16 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      const now = performance.now();
      if (now - lastWheel.current < 330) return;
      lastWheel.current = now;
      select(selected + Math.sign(event.deltaX));
    }}>
    <h1 id="spaces-title" className="sr-only" tabIndex="-1">spaces</h1>
    <div className="space-orbit-details" aria-live="polite">
      <div className="space-event" key={space.id}>
        <p className="space-event-status">{past ? 'past space' : selected === next ? 'next space' : 'upcoming'}</p>
        <time className="space-event-date" dateTime={space.startsAt}>{space.date}</time>
        <p className="space-event-name">{space.name}</p>
        <p className="space-event-stats">{space.distance} · {space.time} · {space.location}</p>
      </div>
      {(!past || passes[space.id]) && <button type="button" className="space-link" onClick={() => setShowPass(true)}>
        {passes[space.id] ? 'view space pass' : 'reserve spot'} <span aria-hidden="true">↗</span>
      </button>}
      {past && !passes[space.id] && next >= 0 && <button type="button" className="space-link" onClick={() => select(next)}>back to next space <span aria-hidden="true">→</span></button>}
    </div>
    <div className="space-orbits">
      {spaces.map((event, index) => {
        const offset = index - selected;
        const preview = offset !== 0 && offset >= -2 && offset <= 3;
        return <button type="button" key={event.id} className="space-orbit"
          tabIndex={-1} aria-hidden={!preview} aria-label={event.name + ' on ' + event.date}
          style={{ '--orbit-offset': offset, '--orbit-distance': Math.abs(offset) }}
          data-past={offset < 0} data-preview={preview} data-current={offset === 0}
          onClick={() => select(index)}>
          <span>{event.date}</span><small>{event.name}</small>
        </button>;
      })}
    </div>
    <nav className="space-stepper" aria-label="choose a space">
      <button type="button" aria-label="previous space" disabled={selected === 0} onClick={() => select(selected - 1)}>←</button>
      {spaces.map((event, index) => <button type="button" key={event.id}
        aria-label={event.name + ' on ' + event.date} aria-current={index === selected ? 'step' : undefined}
        onClick={() => select(index)}><span /></button>)}
      <button type="button" aria-label="next space" disabled={selected === spaces.length - 1} onClick={() => select(selected + 1)}>→</button>
    </nav>
    {active && showPass && <SpacePass space={space} pass={passes[space.id]} close={() => setShowPass(false)} save={savePass} />}
  </div>;
}
