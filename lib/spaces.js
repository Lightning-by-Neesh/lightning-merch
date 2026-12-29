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
    id: 'lightning-abs-feature',
    date: '26 jul',
    startsAt: '2026-07-26',
    name: 'Lightning Abs',
    category: 'Archive feature',
    note: 'Our team fitness programme, profiled in The Morning',
    sourceUrl: 'https://www.themorning.lk/articles/TgufPVGjrTzKrhkP7uJA'
  },
  {
    id: 'colombo-marathon-bib-collection',
    date: '12 sep',
    startsAt: '2026-09-12',
    name: 'Colombo Marathon Bib Collection',
    time: '10:00 am–3:00 pm',
    location: 'Race Course Grand Stand, Colombo 7',
    category: 'Race weekend',
    sourceUrl: 'https://www.colombomarathon.lk/registration'
  },
  {
    id: 'lightning-colombo-marathon',
    date: '13 sep',
    startsAt: '2026-09-13',
    name: 'Lightning × Colombo Marathon',
    location: 'Galle Face, Colombo',
    sourceUrl: 'https://www.themorning.lk/articles/EPqpuZaLqaSJ6MsWPCYf'
  },
  {
    id: 'lightning-aod-coffee-rave',
    date: '03 oct',
    startsAt: '2026-10-03',
    name: 'Lightning × AOD Coffee Rave',
    location: 'AOD, Colombo',
    category: 'Community event',
    sourceUrl: 'https://www.aod.lk/blog'
  },
  {
    id: 'kavishkas-colombo-run',
    date: '10 oct',
    startsAt: '2026-10-10',
    name: 'Kavishka’s Colombo Run',
    distance: '5 km',
    location: 'Colombo',
    note: 'Charity run for Tails of Freedom',
    sourceUrl: 'https://www.thesun.lk/solar_hq/COME-AS-YOU-ARE-JUST-SHOW-UP-KAVISHKA-WEERASINGHE-ON-RUNNING-COMMUNITY-AND-A-BIRTHDAY-RUN-WITH-A-DIFFERENCE/557-305992'
  },
  {
    id: 'lightning-december-run',
    date: '26 dec',
    startsAt: '2026-12-26',
    name: 'Neesh’s Bday Run',
    note: 'Run concluded'
  },
  {
    id: 'lightning-january-run',
    date: 'jan 2027 yk !!',
    startsAt: '2027-01',
    name: 'jan 2027 yk !!',
    tentative: true,
    note: 'Date and details subject to confirmation'
  }
];

export function spaceHasPassed(space, now = Date.now()) {
  if (space.startsAt.length === 7) {
    const [year, month] = space.startsAt.split('-').map(Number);
    const nextMonth = Date.UTC(year, month, 1) - 330 * 60_000; // Midnight in Colombo
    return now >= nextMonth;
  }
  const schedule = space.startsAt.length === 10 ? space.startsAt + 'T23:59:59.999+05:30' : space.startsAt;
  return !(Date.parse(schedule) > now);
}

export function spaceRegistrationUrl(space, now = Date.now()) {
  if (space.tentative || !space.registrationUrl || spaceHasPassed(space, now)) return null;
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
