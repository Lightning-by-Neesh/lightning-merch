import { useLayoutEffect, useRef, useState } from 'react';
import { motionsOff } from './sticker.js';
import './community.css';

const photos = [1011, 103, 1018, 1040, 1050, 1067, 1076, 1084, 164, 176, 177, 180];
const rows = [4, 8, 11, 13, 11, 8, 4];
const tiles = rows.flatMap((count, row) => Array.from({ length: count }, (_, col) => ({
  angle: (col + (row % 2) / 2) * 360 / count,
  latitude: (row - 3) * 24,
  photo: (col + row * 5) % photos.length
})));

export default function Community({ soundControl }) {
  const [selected, select] = useState(null);
  const modal = useRef();
  const picture = useRef();
  const origin = useRef();
  const start = useRef();
  const closing = useRef(false);
  const slide = useRef(0);

  useLayoutEffect(() => {
    if (selected === null) return;
    if (!modal.current.open) modal.current.showModal();
    if (motionsOff.matches) return;
    const image = picture.current;
    const box = image.getBoundingClientRect();
    const tile = origin.current.getBoundingClientRect();
    const from = slide.current ? 'translateX(' + slide.current * 40 + 'px)' :
      'translate(' + (tile.x + tile.width / 2 - box.x - box.width / 2) + 'px,' +
      (tile.y + tile.height / 2 - box.y - box.height / 2) + 'px) scale(.065)';
    const animation = image.animate([{ transform: from, opacity: .45 }, { transform: 'none', opacity: 1 }],
      { duration: slide.current ? 250 : 520, easing: 'cubic-bezier(.22,1,.36,1)' });
    return () => animation.cancel();
  }, [selected]);

  function move(direction) {
    if (closing.current) return;
    slide.current = direction;
    select(index => (index + direction + photos.length) % photos.length);
  }

  async function close() {
    if (closing.current) return;
    closing.current = true;
    if (!motionsOff.matches) {
      await modal.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).finished.catch(() => {});
    }
    modal.current?.close();
    document.getElementById("community-title")?.focus({ preventScroll: true });
    select(null);
    closing.current = false;
  }

  return <>
    <h1 id="community-title" tabIndex="-1">our community</h1>
    <div className="globe-stage">
      <div className="photo-globe" style={{ animationPlayState: selected !== null ? 'paused' : 'running' }}>
        {tiles.map(({ angle, latitude, photo }, i) => <button key={i} type="button" className="globe-tile"
          aria-label={'Open community photo ' + (photo + 1)} style={{ transform: 'rotateY(' + angle + 'deg) rotateX(' + latitude + 'deg) translateZ(var(--radius))' }}
          onClick={event => { origin.current = event.currentTarget; slide.current = 0; select(photo); }}>
          <img alt="" src={'/assets/community/' + photos[photo] + '-thumb.webp'} />
        </button>)}
      </div>
    </div>
    <dialog className="community-viewer" aria-label="Community photo gallery" ref={modal}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={event => { if (event.key === 'ArrowLeft') move(-1); if (event.key === 'ArrowRight') move(1); }}>
      {selected !== null && <>
        <div className="gallery-bar">{soundControl}<button autoFocus onClick={close}>Close ×</button></div>
        <div className="gallery-image" onPointerDown={event => { start.current = event.clientX; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerCancel={() => { start.current = null; }}
          onPointerUp={event => { const dx = event.clientX - start.current; if (start.current !== null && Math.abs(dx) > 45) move(dx < 0 ? 1 : -1); start.current = null; }}>
          <img key={selected} ref={picture} draggable="false" src={'/assets/community/' + photos[selected] + '.webp'} alt={'Community placeholder photograph ' + (selected + 1)} />
        </div>
        <div className="gallery-controls"><button aria-label="Previous photo" onClick={() => move(-1)}>←</button>
          <span aria-live="polite">{selected + 1} / {photos.length} · Swipe to explore</span>
          <button aria-label="Next photo" onClick={() => move(1)}>→</button></div>
      </>}
    </dialog>
  </>;
}
