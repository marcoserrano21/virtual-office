// All the words Marco might want to tweak, in one place. Edit freely.
// Keep it short and plain. No em dashes.

export const SITE_NAME = 'Domain Expansion';

/** One line under the title. Marco picked this one. */
export const HOOK = 'Step inside. 23 bots, one domain, zero misses.';

/** What the sign-in page says under the title. */
export const LOGIN_SUB = 'Private, so you need the password.';

/** The demo route banner. */
export const DEMO_BANNER = 'Sample data. Not live.';

/** Opens when you click Marco's avatar. */
export const ABOUT_ME = {
  name: 'Marco Serrano',
  headline: 'Clean UI, no cap.',
  lines: [
    'Filipino American product designer and developer. Orlando, 407 to the world.',
    'Runs a product design and dev studio with a 23-bot team. Welcome to his Domain Expansion.',
    'Full Sail University, Digital Marketing, class of 2027.',
    'Minimalist, award-level UI or nothing. AI slop gets left on read.',
  ],
  projects: [
    { name: 'Demo Drive Hub', note: 'discontinued pilot' },
    { name: 'RealCost', url: 'https://realcost-xi.vercel.app/' },
    { name: 'Marco Locked-In', url: 'https://locked-in-marco.vercel.app/' },
    { name: 'AI Anxiety essay', url: 'https://aihumanagency.vercel.app/' },
    { name: 'Lightwork', note: 'Expo prototype' },
    { name: 'Portfolio rebuild', note: 'chat-style' },
  ] as { name: string; url?: string; note?: string }[],
};

/** Small footer. Numbers come from docs/CHANGELOG.md and the perf files, measured, not guessed. */
export const BUILT_WITH = {
  stack: 'Cloudflare Workers + Durable Object, Vite, Three.js, TypeScript',
  budget: '$0 budget',
  /** From the latest measured perf run: screenshots/perf-v120.json and perf-v120-idle-settled.json. */
  perf: '72 draw calls a frame, 1 fps when idle, 0 when the tab is hidden',
  caseStudyUrl: 'https://github.com/marcoserrano21/virtual-office/blob/master/docs/case-study.md',
};

export const CHANGELOG_URL = 'https://github.com/marcoserrano21/virtual-office/blob/master/docs/CHANGELOG.md';
