export const spaces = [
  {
    id: 'peppermint-launch-run',
    date: '03 may',
    startsAt: '2026-05-03T07:00:00+05:30',
    name: 'Lightning Launch Run',
    distance: '5 km',
    time: '7:00 am meetup',
    location: 'Peppermint Café, Colombo',
    sourceUrl: 'https://www.thesun.lk/solar_hq/Why-is-everyone-Running-Now-Inside-Colombo-s-Super-Fun-Run-Club/557-305220'
  },
  {
    id: 'lightning-colombo-marathon',
    date: '13 sep',
    startsAt: '2026-09-13',
    name: 'Lightning × Colombo Marathon',
    location: 'Galle Face, Colombo',
    sourceUrl: 'https://www.themorning.lk/articles/EPqpuZaLqaSJ6MsWPCYf'
  }
];

export function spaceRegistrationUrl(space, now = Date.now()) {
  if (!space.registrationUrl || !(Date.parse(space.startsAt) > now)) return null;
  try {
    const url = new URL(space.registrationUrl);
    if (url.username || url.password) return null;
    if (url.origin === 'https://forms.gle' && /^\/[\w-]+\/?$/.test(url.pathname)) return url.href;
    if (url.origin === 'https://docs.google.com' &&
        /^\/forms\/d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(url.pathname)) return url.href;
  } catch {
    // A missing or malformed link should never send runners to the wrong page.
  }
  return null;
}
