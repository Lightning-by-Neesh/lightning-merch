import { useCallback, useEffect, useRef, useState } from 'react';

export default function useSoundtrack(inSite) {
  const audio = useRef();
  const requested = useRef(false);
  const attempt = useRef(0);
  const [enabled, setEnabled] = useState(false);

  const stop = useCallback(() => {
    attempt.current += 1;
    requested.current = false;
    audio.current?.pause();
    setEnabled(false);
  }, []);

  const play = useCallback(() => {
    if (!audio.current) {
      const track = new Audio('/assets/doomsday-instrumental.mp3');
      track.loop = true;
      track.volume = .35;
      audio.current = track;
    }

    const currentAttempt = ++attempt.current;
    requested.current = true;
    setEnabled(true);
    audio.current.play().catch(() => {
      if (currentAttempt === attempt.current && !document.hidden) stop();
    });
  }, [stop]);

  function enter() {
    try {
      if (localStorage.getItem('bolt-music') === 'off') return;
    } catch { /* Storage is optional. */ }
    play();
  }

  function toggle() {
    const next = !requested.current;
    try { localStorage.setItem('bolt-music', next ? 'on' : 'off'); } catch { /* Storage is optional. */ }
    if (next) play();
    else stop();
  }

  useEffect(() => {
    function visibility() {
      if (document.hidden) {
        attempt.current += 1;
        audio.current?.pause();
      } else if (requested.current && inSite) {
        play();
      }
    }
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [inSite, play]);

  useEffect(() => {
    if (!inSite && requested.current) stop();
  }, [inSite, stop]);

  useEffect(() => () => {
    attempt.current += 1;
    audio.current?.pause();
  }, []);

  return { enter, toggle, enabled };
}
