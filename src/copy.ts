// All the words Marco might want to tweak, in one place. Edit freely.
// Keep it short and plain. No em dashes.

import { TEAM, isActiveBot } from './team';

/** How many bots are on the team, from the roster in team.ts, so the copy stays true. */
export const BOT_COUNT = TEAM.filter(isActiveBot).length;

export const SITE_NAME = 'Domain Expansion';

/** Studio wordmark. The office name stays Domain Expansion. */
export const WORDMARK = 'Serrano Signal';

/** One line under the title. Marco picked this one. */
export const HOOK = `Step inside. ${BOT_COUNT} active bots, one domain.`;

/** What the sign-in page says under the title. */
export const LOGIN_SUB = 'Private, so you need the password.';

/** The demo route banner. */
export const DEMO_BANNER = 'Sample data. Not live.';

/** Opens when you click Marco's avatar. */
export const ABOUT_ME = {
  name: 'Marco Serrano',
  headline: 'Clean UI, no cap.',
  lines: [
    'Filipino product designer and developer. Orlando, from 805 to the world.',
    `Runs ${WORDMARK}, a product design and dev studio with ${BOT_COUNT} active bots and 16 scenery bots. Welcome to his Domain Expansion.`,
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
  /** From the latest measured perf run (1.3.1 perf records in docs/CHANGELOG.md). */
  perf: 'All 29 chibi GLB characters in office, ~210 draw calls a frame, 1 fps when idle, 0 when the tab is hidden',
  caseStudyUrl: 'https://github.com/marcoserrano21/virtual-office/blob/master/docs/case-study.md',
};

export const CHANGELOG_URL = 'https://github.com/marcoserrano21/virtual-office/blob/master/docs/CHANGELOG.md';
