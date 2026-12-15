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

  const getTrack = useCallback(() => {
    if (!audio.current) {
      const track = new Audio('/assets/lightning-beat-v3.mp3');
      track.loop = true;
      track.volume = .35;
      audio.current = track;
    }

    return audio.current;
  }, []);

  const prepare = useCallback(() => {
    const track = getTrack();
    track.muted = true;
    track.play().catch(() => {});
  }, [getTrack]);

  const play = useCallback(() => {
    const track = getTrack();
    if (track.muted) {
      track.currentTime = 0;
      track.muted = false;
    }
    const currentAttempt = ++attempt.current;
    requested.current = true;
    setEnabled(true);
    track.play().catch(() => {
      if (currentAttempt === attempt.current && !document.hidden) stop();
    });
  }, [getTrack, stop]);

  function toggle() {
    if (requested.current) stop();
    else play();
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

  return { enter: play, prepare, toggle, enabled };
}
