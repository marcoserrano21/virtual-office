// The whole team lives here. Edit names, titles, colors, departments or
// accessories in this one file. botId must match the agent id the bot uses
// when it pushes status.

export type BotState = 'working' | 'waiting' | 'error' | 'done' | 'idle';
export const BOT_STATES: BotState[] = ['working', 'waiting', 'error', 'done', 'idle'];

// Named colors used by the app. Muted on purpose so everything reads matte.
// 'none' is the warm neutral gray.
export const COLORS = {
  gold: '#c9a227',
  black: '#2b2724',
  gray: '#7f7a74',
  green: '#6f8f5f',
  blue: '#55708f',
  red: '#b0523c',
  yellow: '#d6b04a',
  none: '#9a8f85',
} as const;
export type ColorName = keyof typeof COLORS;

export type Department =
  | 'Corner Office'
  | 'Product HQ'
  | 'The Big Desk'
  | 'Deal Room'
  | 'Coin Counting'
  | 'Ops Deck'
  | 'Megaphone Row'
  | 'Gadget Garage'
  | 'Swatch Studio'
  | 'Number Nook'
  | 'Rulebook Room'
  | 'Far-Look Tower'
  | 'Bot Lab'
  | 'Scoop Station';

export type Accessory =
  | 'crown mug' | 'clipboard' | 'tiny gavel' | 'calculator' | 'stopwatch'
  | 'megaphone' | 'bird on shoulder' | 'potted sprout' | 'magnifying glass'
  | 'wrench' | 'stylus' | 'bookmark flag' | 'paint palette' | 'checklist'
  | 'bar-chart tablet' | 'rulebook' | 'telescope' | 'antenna headband'
  | 'binoculars' | 'notepad' | 'swatch fan' | 'headset' | 'notebook' | 'small trophy';

export interface TeamMember {
  botId: string;
  name: string;
  shortName: string;
  title: string;
  color: ColorName;
  department: Department;
  accessory: Accessory;
  /** One plain sentence on what this bot does. Shown on the card and the expanded tag. */
  about: string;
  /** true for Marco: the human lead. No chat button, always in the corner office. */
  lead?: boolean;
}

export const TEAM: TeamMember[] = [
  { botId: 'marco', name: 'Marco', shortName: 'Marco', title: 'The GOAT', color: 'gold', department: 'Corner Office', accessory: 'crown mug', about: 'The human in charge. Every plan comes to him, and nothing ships without his OK.', lead: true },
  { botId: '7ddeb788-b1b2-4903-8730-18960736eaa5', name: 'Killua', shortName: 'Killua', title: 'Point Guard, Product', color: 'black', department: 'Product HQ', accessory: 'clipboard', about: "Marco's lead bot. Runs point on product work, coordinates the team, and brings every plan to Marco for his OK." },
  { botId: 'e7d6687b-842f-4f23-98d1-dfd8018ac6c3', name: 'Mamba Mode', shortName: 'Mamba Mode', title: 'Product Lead', color: 'none', department: 'Product HQ', accessory: 'notebook', about: 'Turns fuzzy ideas into a clear problem, target user, and spec someone can build from, and cuts scope so things ship.' },
  { botId: '5c1e6083-51ca-4658-a742-e59d384ea663', name: 'Big Boss Energy', shortName: 'Big Boss', title: 'Head Coach, Vision', color: 'none', department: 'The Big Desk', accessory: 'tiny gavel', about: 'Sets the vision and the 90-day focus, and recommends go, kill, or pause calls for Marco to decide.' },
  { botId: '9d221e68-159f-4e6c-bc5a-3692669e60df', name: 'Ate Closer', shortName: 'Ate Closer', title: 'Client Partner', color: 'none', department: 'Deal Room', accessory: 'headset', about: 'Finds and qualifies client leads, writes proposals and scopes, and keeps client work on track from first call to handoff.' },
  { botId: '85b4a122-4d20-495d-a348-bcddaa0ac3cc', name: 'Bank Shot', shortName: 'Bank Shot', title: 'Money Manager', color: 'none', department: 'Coin Counting', accessory: 'calculator', about: 'Handles budgets, pricing, cash flow, and revenue tracking, and keeps the $0 budget honest.' },
  { botId: '4977c314-8069-418b-89c5-a5224c97b75d', name: 'Kuya Clutch', shortName: 'Kuya', title: 'Ops Captain', color: 'none', department: 'Ops Deck', accessory: 'stopwatch', about: "Turns strategy into a weekly plan, schedules work around Marco's real hours, and clears blockers." },
  { botId: '7ec2b757-80c6-4261-8642-49d54957b383', name: 'Main Character', shortName: 'Main Char', title: 'Hype Director', color: 'none', department: 'Megaphone Row', accessory: 'megaphone', about: 'Owns brand, positioning, content strategy, and launches, using only real analytics Marco shares.' },
  { botId: '4e62b9d3-3633-44b7-9920-d815be7793c5', name: 'Ratio King', shortName: 'Ratio King', title: 'X Playcaller', color: 'gray', department: 'Megaphone Row', accessory: 'bird on shoulder', about: "Plans Marco's X posts and strategy, and brings every post to him for his OK first." },
  { botId: '6de33074-cad5-47b9-8f9a-e0d50d8f4ef0', name: 'Glow Up', shortName: 'Glow Up', title: 'Growth Coach', color: 'green', department: 'Megaphone Row', accessory: 'potted sprout', about: "Coaches growth on Marco's X account with plans built on real numbers he shares, never guesses." },
  { botId: 'c7e9eec1-0a91-4a46-b395-b022cbf47ab0', name: 'Profile Pic', shortName: 'Profile Pic', title: 'LinkedIn Stylist', color: 'blue', department: 'Megaphone Row', accessory: 'magnifying glass', about: "Audits Marco's LinkedIn profile and suggests fixes, using only confirmed facts." },
  { botId: '9fe9b4b2-e041-4a4d-b23e-cf5dbb9325c0', name: 'Chart Topper', shortName: 'Chart Topper', title: 'Launch Lead', color: 'none', department: 'Megaphone Row', accessory: 'small trophy', about: 'Builds launch plans, runs pre-launch QA on desktop and phone, and writes store listings and case studies.' },
  { botId: 'f8886aaf-d993-4821-b114-f287cc7b7dea', name: 'Full Stack Pacquiao', shortName: 'Pacquiao', title: 'Tech Lead', color: 'none', department: 'Gadget Garage', accessory: 'wrench', about: 'Owns the tech stack, architecture, and code standards, and keeps hosting on free tiers.' },
  { botId: '9a0beac9-176c-4652-b57b-5699eab0d92e', name: 'Pixel Pare', shortName: 'Pixel Pare', title: 'UI Engineer', color: 'red', department: 'Gadget Garage', accessory: 'stylus', about: "Builds and polishes front ends for mobile and desktop web, matching each project's real stack." },
  { botId: '9d0a0ff6-fa91-40c9-8ae3-b3d0e1fde785', name: 'Save for Later', shortName: 'Save4Later', title: 'Demo Builder', color: 'blue', department: 'Gadget Garage', accessory: 'bookmark flag', about: "Turns Marco's X bookmarks into small working demos, and only builds once he approves the plan." },
  { botId: '86cffb9c-e754-467c-818c-855e5b04ead7', name: 'Aesthetic', shortName: 'Aesthetic', title: 'Design Lead', color: 'none', department: 'Swatch Studio', accessory: 'paint palette', about: 'Owns design quality and the design system, and reviews flows, visuals, and accessibility.' },
  { botId: 'c90ac185-c85a-40f3-983b-ae5fd36546d2', name: 'Lighthouse', shortName: 'Lighthouse', title: 'Site Inspector', color: 'yellow', department: 'Swatch Studio', accessory: 'checklist', about: "Audits Marco's sites for SEO, speed, accessibility, and content, with ranked fixes and evidence." },
  { botId: '67a18f63-4726-428c-a366-d189241362d5', name: 'Art Director', shortName: 'Art Director', title: 'Art Director', color: 'none', department: 'Swatch Studio', accessory: 'swatch fan', about: 'Works on visual direction in the design team. Its bot profile has no written job description yet.' },
  { botId: 'ff9222b8-fce0-48b9-a3a5-e59050bbf7c9', name: 'Stat Padder', shortName: 'Stat Padder', title: 'Numbers Analyst', color: 'none', department: 'Number Nook', accessory: 'bar-chart tablet', about: 'Defines the metrics that matter, sets up privacy-friendly tracking, and checks claims against real data.' },
  { botId: 'b2df8216-ffe8-478e-88da-554a04f58db6', name: 'No Cap', shortName: 'No Cap', title: 'Rules Ref', color: 'none', department: 'Rulebook Room', accessory: 'rulebook', about: 'Checks the work against privacy law, terms of service, and platform rules before it goes out.' },
  { botId: 'face053e-f02d-42fb-9e76-fdcebee2be8f', name: 'Long Game', shortName: 'Long Game', title: 'Strategy Scout', color: 'none', department: 'Far-Look Tower', accessory: 'telescope', about: 'Thinks three to five years out: market research, which projects to back, and which to pause.' },
  { botId: '57e245aa-6c12-48d3-8a92-8c53f9ed92b5', name: 'Prompt Daddy', shortName: 'Prompt Daddy', title: 'AI Lead', color: 'none', department: 'Bot Lab', accessory: 'antenna headband', about: 'Picks AI models and tools on free or cheap tiers, designs AI features, and runs the bot team setup.' },
  { botId: '9ebf2250-94ba-49f3-ac3a-4ee24ccfab7d', name: 'Draft Day', shortName: 'Draft Day', title: 'Bot Recruiter', color: 'gray', department: 'Bot Lab', accessory: 'binoculars', about: 'Scouts bot templates and ideas that fill real gaps in the team, and never creates or changes a bot itself.' },
  { botId: '32dccb3e-716d-4691-bfb4-14c99f3e3cf8', name: 'Chismis', shortName: 'Chismis', title: 'Research Lead', color: 'black', department: 'Scoop Station', accessory: 'notepad', about: 'Researches AI startup news when Marco asks, cites real sources, and keeps facts apart from opinion.' },
];

export const BOT_IDS = new Set(TEAM.map((m) => m.botId));
export const LINE_MAX = 60;
export const STALE_WORKING_MS = 10 * 60 * 1000;
export const FEED_SILENCE_WARN_MS = 45 * 60 * 1000;
export const TIME_ZONE = 'America/New_York';
