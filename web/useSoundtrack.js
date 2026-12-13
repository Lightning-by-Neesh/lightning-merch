import { useEffect, useRef, useState } from 'react';

export default function useSoundtrack(inSite) {
  const audio = useRef();
  const wanted = useRef(false);
  const [playing, setPlaying] = useState(false);

  function play() {
    if (!audio.current) {
      const track = new Audio('/assets/doomsday-instrumental.mp3');
      track.loop = true;
      track.volume = .18;
      track.onplay = () => setPlaying(true);
      track.onpause = () => setPlaying(false);
      audio.current = track;
    }
    wanted.current = true;
    audio.current.play().catch(() => setPlaying(false));
  }

  function enter() {
    try { if (localStorage.getItem('bolt-music') === 'off') return; } catch { /* Storage is optional. */ }
    play();
  }

  function toggle() {
    const on = !audio.current || audio.current.paused;
    try { localStorage.setItem('bolt-music', on ? 'on' : 'off'); } catch { /* Storage is optional. */ }
    if (on) play();
    else { wanted.current = false; audio.current.pause(); }
  }

  useEffect(() => {
    if (!inSite) { wanted.current = false; audio.current?.pause(); }
    function visibility() {
      if (document.hidden) audio.current?.pause();
      else if (wanted.current && inSite) play();
    }
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [inSite]);

  useEffect(() => () => { audio.current?.pause(); }, []);
  return { enter, toggle, playing };
}
