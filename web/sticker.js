export const motionsOff = matchMedia('(prefers-reduced-motion: reduce)');

const Audio = window.AudioContext || window.webkitAudioContext;
let audio;
let shutter;

export function playStickerShutter(event) {
  if (!event.isTrusted || !Audio) return;
  try {
    audio ||= new Audio();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    if (!shutter) {
      const sampleRate = audio.sampleRate;
      shutter = audio.createBuffer(1, Math.ceil(sampleRate * .19), sampleRate);
      const samples = shutter.getChannelData(0);
      let lowNoise = 0;
      for (let i = 0; i < samples.length; i++) {
        const time = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lowNoise += (white - lowNoise) * .12;
        const travel = Math.max(0, 1 - Math.abs(time - .028) / .027);
        const lock = Math.max(0, time - .049);
        const strike = time < .049 ? 0 : Math.min(lock / .003, 1) * Math.exp(-lock * 46);
        const ring = Math.sin(2 * Math.PI * 447 * lock) * .23 + Math.sin(2 * Math.PI * 735 * lock) * .12;
        const thump = Math.sin(2 * Math.PI * (115 * lock - 154 * lock ** 2)) * .24;
        samples[i] = travel * lowNoise * .105 + strike * (lowNoise * .24 + ring + thump) * .46;
      }
    }
    const source = audio.createBufferSource();
    source.buffer = shutter;
    source.connect(audio.destination);
    source.start();
  } catch { /* Keep the product usable if audio is unavailable. */ }
}
let cancelFlight;

export function stickerPose(node, source = node) {
  if (!node || !source?.naturalWidth) return null;
  const bounds = node.getBoundingClientRect();
  if (!bounds.width || bounds.bottom < 0 || bounds.top > innerHeight) return null;
  let matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
  if (node.classList.contains('art')) {
    matrix = new DOMMatrixReadOnly(getComputedStyle(node.parentElement).transform).multiply(matrix);
  }
  const scale = Math.hypot(matrix.a, matrix.b) *
    Math.min(node.offsetWidth / source.naturalWidth, node.offsetHeight / source.naturalHeight);
  return {
    src: source.currentSrc || source.src, width: source.naturalWidth, height: source.naturalHeight,
    x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2,
    angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI, scale
  };
}

export function flySticker(from, to, destination, dialog, opening, crossfade = false) {
  if (!from || !to || motionsOff.matches) return;
  cancelFlight?.();
  const overlay = document.createElement('div');
  overlay.className = 'sticker-flight';
  overlay.setAttribute('aria-hidden', 'true');
  const art = new Image();
  art.src = from.src;
  art.alt = '';
  art.className = 'flying-art';
  art.style.width = from.width + 'px';
  art.style.height = from.height + 'px';
  overlay.append(art);
  (opening ? dialog : document.body).append(overlay);

  const frame = (pose, offset, multiplier = 1) => ({
    offset,
    transform: 'translate(' + (pose.x - from.width / 2) + 'px,' +
      (pose.y - from.height / 2) + 'px) rotate(' + pose.angle + 'deg) scale(' + pose.scale * multiplier + ')'
  });
  const duration = opening ? 700 : 560;
  const animation = art.animate([
    frame(from, 0),
    frame({ ...to, y: to.y - (opening ? 12 : 4), angle: to.angle + (opening ? 9 : -4) }, .76, opening ? 1.06 : .96),
    frame(to, 1)
  ], { duration, easing: opening ? 'cubic-bezier(.2,.77,.22,1)' : 'cubic-bezier(.32,.04,.2,1)' });
  const revealAt = opening ? .36 : .42;
  const hide = destination.animate([
    { opacity: 0 },
    { opacity: 0, offset: revealAt },
    { opacity: crossfade ? 1 : 0 }
  ], { duration, easing: 'ease-in-out', fill: 'both' });
  const dissolve = crossfade && overlay.animate([
    { opacity: 1 },
    { opacity: 1, offset: revealAt },
    { opacity: 0 }
  ], { duration, easing: 'ease-in-out', fill: 'both' });
  let fade;
  if (!opening) {
    const backdrop = document.createElement('div');
    backdrop.className = 'sticker-flight-veil';
    overlay.prepend(backdrop);
    fade = backdrop.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 400, fill: 'forwards' });
  }
  const cleanup = () => {
    overlay.remove();
    hide.cancel();
    if (dissolve) dissolve.cancel();
    fade?.cancel();
    cancelFlight = undefined;
  };
  cancelFlight = () => { animation.onfinish = null; animation.cancel(); cleanup(); };
  animation.onfinish = cleanup;
}

export function finishFlight() {
  cancelFlight?.();
}
