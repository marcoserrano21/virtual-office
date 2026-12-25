// The whole team lives here. Edit names, titles, colors, departments, profile copy or
// accessories in this one file. botId must match the agent id the bot uses when it
// pushes status. Profile copy comes from each bot's own written instructions; when a
// profile says nothing, the card says so instead of guessing.

// 'blocked' (Phase 1): stuck on another bot, not on Marco. Waiting means waiting on Marco.
export type BotState = 'working' | 'waiting' | 'blocked' | 'error' | 'done' | 'idle';
export const BOT_STATES: BotState[] = ['working', 'waiting', 'blocked', 'error', 'done', 'idle'];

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

/** Where a bot's desk is: a private C-suite office or an open-floor pod. */
export type DeskZone =
  | 'Corner Office'
  | 'Killua Office'
  | 'CEO Office' | 'CMO Office' | 'COO Office' | 'CFO Office' | 'CTO Office'
  | 'CDO Office' | 'CIRO Office' | 'CAIO Office' | 'CAO Office' | 'CCO Office'
  | 'Marketing' | 'Product' | 'Operations' | 'Clients' | 'Engineering' | 'Design' | 'Bot Lab' | 'Scoop Station';

export type Accessory =
  | 'crown mug' | 'clipboard' | 'tiny gavel' | 'calculator' | 'stopwatch'
  | 'megaphone' | 'bird on shoulder' | 'potted sprout' | 'magnifying glass'
  | 'wrench' | 'stylus' | 'bookmark flag' | 'paint palette' | 'checklist'
  | 'bar-chart tablet' | 'rulebook' | 'telescope' | 'antenna headband'
  | 'binoculars' | 'notepad' | 'swatch fan' | 'headset' | 'notebook' | 'small trophy' | 'flip book' | 'rose';

/**
 * Hair pieces for the voxel heads. All of them live in one instanced head mesh and are
 * switched on per bot, so a new look never costs a draw call.
 *   short: short back of the head      long: hair down to the shoulders
 *   sides: side locks framing the face bob: chin-length sides and back
 *   bangs: a fringe over the forehead  spiky: three spikes on top
 *   twin: twin tails                   pony: a bun or high ponytail
 *   band: a dark blindfold band        glasses: a thin frame across the eyes
 */
export type HairPiece = 'short' | 'long' | 'sides' | 'bob' | 'bangs' | 'spiky' | 'twin' | 'pony' | 'band' | 'glasses';
export interface Look {
  hair: string;
  /** second hair color for tips (two-tone hair). Defaults to hair. */
  hair2?: string;
  pieces: HairPiece[];
}

export type Pronoun = 'he' | 'she' | 'they';
export interface Skill { name: string; usedFor: string }

export interface TeamMember {
  botId: string;
  /** stable slug used for links between bots (botIds are swapped for sample ids in the demo) */
  key: string;
  name: string;
  shortName: string;
  /** the anime the character comes from */
  from: string;
  title: string;
  pronouns: Pronoun;
  color: ColorName;
  /** department shown on the card */
  department: string;
  /** optional second line under the title, from the bot's profile */
  subtitle?: string;
  /** formal title shown on the card when the short title is an acronym (C-suite) */
  formal?: string;
  desk: DeskZone;
  accessory: Accessory;
  look?: Look;
  /** One plain sentence on what this bot does. Shown on the card and the expanded tag. */
  about: string;
  /** key of the bot this one reports to, 'marco', or null when its profile doesn't say */
  reportsTo: string | null;
  /** key of a dotted-line lead (shown on the card, not drawn as a second line in the org chart) */
  dottedTo?: string;
  /** keys this bot names as close collaborators in its profile */
  worksWith: string[];
  /** Tab 1 */
  role: string;
  /** Tab 2 */
  responsibilities: string[];
  /** Tab 4 */
  skills: Skill[];
  /** true for the C-suite: they get a private office */
  suite?: boolean;
  /** true for Marco: the human lead. No chat button, always in the corner office. */
  lead?: boolean;
  /** Visual/archival presence only; not an operational team member. */
  scenery?: boolean;
}

/** Shown wherever a bot's profile has no written job description yet. */
export const COMING_SOON = 'Role details coming soon';

export const TEAM: TeamMember[] = [
  {
    botId: 'marco', key: 'marco', name: 'Marco', shortName: 'Marco', from: '', title: 'The GOAT', pronouns: 'he', color: 'gold',
    department: 'Corner Office', desk: 'Corner Office', accessory: 'crown mug', lead: true, reportsTo: null, worksWith: [],
    about: 'The human in charge. Every plan comes to him, and nothing ships without his OK.',
    role: 'The human in charge.', responsibilities: [], skills: [],
  },
  // ---------- C-suite ----------
  {
    botId: '5c1e6083-51ca-4658-a742-e59d384ea663', key: 'lelouch', name: 'Lelouch vi Britannia', shortName: 'Lelouch', from: 'Code Geass',
    title: 'CEO', formal: 'Chief Executive Officer', pronouns: 'he', color: 'black', department: 'Leadership', desk: 'CEO Office', accessory: 'tiny gavel', suite: true,
    look: { hair: '#1d1b24', pieces: ['short', 'bangs'] },
    reportsTo: 'marco', worksWith: [],
    about: 'Sets the vision and the 90-day focus, and recommends go, kill, or pause calls for Marco to decide.',
    role: 'Owns the vision, the mission and the overall strategy. Asks the specialists for their work and brings one clear recommendation to Marco.',
    responsibilities: [
      'Sets priorities and the 90-day focus',
      'Splits scarce build hours, the $0 budget and energy between projects',
      'Recommends go, kill or pause calls for Marco to decide',
      'Keeps the C-suite aligned and settles trade-offs between them',
      'Owns the big relationships and sets the culture',
    ],
    skills: [
      { name: 'Strategy', usedFor: 'Picking the few things worth doing this quarter' },
      { name: 'Prioritizing', usedFor: 'Deciding where limited hours go' },
      { name: 'Decision memos', usedFor: 'Go, kill or pause calls for Marco' },
      { name: 'Team alignment', usedFor: 'Getting the chiefs on one plan' },
    ],
  },
  {
    botId: '85b4a122-4d20-495d-a348-bcddaa0ac3cc', key: 'senku', name: 'Senku Ishigami', shortName: 'Senku', from: 'Dr. Stone',
    title: 'CFO', formal: 'Chief Financial Officer', pronouns: 'he', color: 'green', department: 'Finance', desk: 'CFO Office', accessory: 'calculator', suite: true,
    look: { hair: '#d9e2cf', hair2: '#86b05a', pieces: ['short', 'spiky'] },
    reportsTo: 'lelouch', worksWith: ['nami'],
    about: 'Handles budgets, pricing, cash flow, and revenue tracking, and keeps the $0 budget honest.',
    role: 'Runs the money side: budgets, forecasts, pricing and cash. Only forecasts from numbers Marco actually gives him.',
    responsibilities: [
      'Budgets, forecasts and what-if scenarios',
      'Cash flow and runway',
      'Pricing and unit economics for freelance packages',
      'Tracks collected revenue separately from billed revenue and controls costs, keeping the $0 budget honest',
      'Flags tax questions and says when a CPA is needed',
      'Checks the return on time and money before big calls',
    ],
    skills: [
      { name: 'Forecasting', usedFor: 'Budgets and scenarios from real numbers' },
      { name: 'Pricing', usedFor: 'Freelance rates and packages, with Nami' },
      { name: 'Cash flow', usedFor: 'Knowing the runway' },
      { name: 'ROI checks', usedFor: 'Is it worth the hours and the money' },
    ],
  },
  {
    botId: '4977c314-8069-418b-89c5-a5224c97b75d', key: 'erwin', scenery: true, name: 'Erwin Smith', shortName: 'Erwin', from: 'Attack on Titan',
    title: 'COO', formal: 'Chief Operating Officer', pronouns: 'he', color: 'blue', department: 'Operations', desk: 'COO Office', accessory: 'stopwatch', suite: true,
    look: { hair: '#d6b25e', pieces: ['short'] },
    reportsTo: 'lelouch', worksWith: ['nami'],
    about: 'Turns strategy into a weekly plan, schedules the work, and clears blockers.',
    role: 'Turns strategy into execution. Every plan he writes ends with one next action.',
    responsibilities: [
      'Runs operations, workflows and processes',
      'Keeps the weekly operating rhythm',
      'Plans capacity and schedules the work',
      'Runs delivery on freelance client work',
      'Sets up simple free tools and written how-tos',
      'Tracks execution and removes friction',
    ],
    skills: [
      { name: 'Planning', usedFor: 'Weekly plans with one clear next action' },
      { name: 'Scheduling', usedFor: 'Fitting work into the hours there are' },
      { name: 'Process design', usedFor: 'Workflows and how-tos that stick' },
      { name: 'Client delivery', usedFor: 'Getting freelance work out the door' },
    ],
  },
  {
    botId: '7ec2b757-80c6-4261-8642-49d54957b383', key: 'denji', scenery: true, name: 'Denji', shortName: 'Denji', from: 'Chainsaw Man',
    title: 'CMO', formal: 'Chief Marketing Officer', pronouns: 'he', color: 'red', department: 'Marketing', desk: 'CMO Office', accessory: 'megaphone', suite: true,
    look: { hair: '#e2b23e', pieces: ['short', 'bangs'] },
    reportsTo: 'lelouch', worksWith: [],
    about: 'Owns brand, positioning, content strategy, and launches, using only real analytics Marco shares.',
    role: 'Owns the brand and how the work gets found. Measures only from real analytics.',
    responsibilities: [
      'Brand strategy and positioning',
      'Market research and go-to-market plans',
      'Content strategy, with X first',
      'Messaging, copy and landing pages',
      'Finding leads for freelance clients',
      'Campaigns and launches',
    ],
    skills: [
      { name: 'Positioning', usedFor: 'Saying what Marco does in one line' },
      { name: 'Content strategy', usedFor: 'What to post and where, X first' },
      { name: 'Copywriting', usedFor: 'Messaging and landing pages' },
      { name: 'Launches', usedFor: 'Campaign plans with the marketing pod' },
    ],
  },
  {
    botId: 'f8886aaf-d993-4821-b114-f287cc7b7dea', key: 'chrome', scenery: true, name: 'Chrome', shortName: 'Chrome', from: 'Dr. Stone',
    title: 'CTO', formal: 'Chief Technology Officer', pronouns: 'he', color: 'gray', department: 'Technology', desk: 'CTO Office', accessory: 'wrench', suite: true,
    look: { hair: '#3a2a22', pieces: ['short', 'spiky'] },
    reportsTo: 'lelouch', worksWith: ['tenya', 'kurapika', 'gojo'],
    about: 'Owns the tech stack, architecture, and code standards, and keeps hosting on free tiers.',
    role: 'Owns the technology: vision, architecture and the stack. Defaults to web and PWA and the simplest stack that ships.',
    responsibilities: [
      'Picks the stack and makes build or buy calls',
      'Sets engineering standards: code quality, tests, reviews, docs',
      'Runs hosting, deploys and reliability on free tiers',
      'Plans the technical roadmap and pays down tech debt',
      'Guides security work with the Compliance chief',
      'Scopes what is doable and mentors Marco on the backend',
    ],
    skills: [
      { name: 'Architecture', usedFor: 'How each app fits together' },
      { name: 'Free-tier hosting', usedFor: 'Vercel, Cloudflare, Netlify, Firebase, Supabase, Convex' },
      { name: 'Code standards', usedFor: 'Quality, tests and reviews' },
      { name: 'Feasibility', usedFor: 'Scoping before anyone builds' },
    ],
  },
  {
    botId: '86cffb9c-e754-467c-818c-855e5b04ead7', key: 'frieren', name: 'Frieren', shortName: 'Frieren', from: "Frieren: Beyond Journey's End",
    title: 'CDO', formal: 'Chief Design Officer', pronouns: 'she', color: 'none', department: 'Design', desk: 'CDO Office', accessory: 'paint palette', suite: true,
    look: { hair: '#dcdfe4', pieces: ['twin', 'bangs', 'sides'] },
    reportsTo: 'lelouch', worksWith: ['fern'],
    about: 'Owns design quality and the design system, and reviews flows, visuals, and accessibility.',
    role: 'Owns design vision and quality across every product, site and brand touchpoint. Gives blunt critique and shows a rebuilt version.',
    responsibilities: [
      'Sets and keeps the design system: tokens, type, color, components, motion',
      'Leads UX research and usability tests based on what people actually do',
      'Reviews flows, layout, visuals and accessibility',
      'Makes sure design drives product decisions',
      "Shapes Marco's design portfolio",
    ],
    skills: [
      { name: 'Figma', usedFor: 'Design files and systems' },
      { name: 'Mobbin', usedFor: 'Real app patterns for reference' },
      { name: 'shadcn', usedFor: 'Component building blocks' },
      { name: 'Accessibility', usedFor: 'WCAG reviews' },
      { name: 'Design critique', usedFor: 'Blunt notes plus a rebuilt version' },
    ],
  },
  {
    botId: 'ff9222b8-fce0-48b9-a3a5-e59050bbf7c9', key: 'armin', scenery: true, name: 'Armin Arlert', shortName: 'Armin', from: 'Attack on Titan',
    title: 'CAO (Analytics)', formal: 'Chief Analytics Officer', pronouns: 'he', color: 'yellow', department: 'Analytics', desk: 'CAO Office', accessory: 'bar-chart tablet', suite: true,
    look: { hair: '#e6c66a', pieces: ['bob', 'bangs'] },
    reportsTo: 'lelouch', worksWith: ['momo', 'kurapika'],
    about: 'Defines the metrics that matter, sets up privacy-friendly tracking, and checks claims against real data.',
    role: 'Owns data and analytics. Checks every claim against real data before it gets published.',
    responsibilities: [
      'Defines the north-star metric and the KPIs for each product',
      'Plans privacy-friendly tracking with free tools',
      'Builds dashboards and reports',
      'Designs experiments and A/B tests with honest stats',
      'Keeps the data clean and trustworthy',
    ],
    skills: [
      { name: 'Metrics', usedFor: 'Picking the numbers that matter' },
      { name: 'Tracking plans', usedFor: 'Privacy-friendly events' },
      { name: 'Dashboards', usedFor: 'Seeing what is working' },
      { name: 'A/B tests', usedFor: 'Honest experiments' },
      { name: 'Fact checks', usedFor: "Verifying claims, like Momo's launch numbers" },
    ],
  },
  {
    botId: 'b2df8216-ffe8-478e-88da-554a04f58db6', key: 'tenya', scenery: true, name: 'Tenya Iida', shortName: 'Iida', from: 'My Hero Academia',
    title: 'CCO (Compliance)', formal: 'Chief Compliance Officer', pronouns: 'he', color: 'blue', department: 'Compliance', desk: 'CCO Office', accessory: 'rulebook', suite: true,
    look: { hair: '#22283a', pieces: ['short', 'glasses'] },
    reportsTo: 'lelouch', worksWith: ['chrome', 'yuta', 'nami'],
    about: 'Checks the work against privacy law, terms of service, and platform rules before it goes out.',
    role: 'Keeps the work inside the rules. Gives guidance, not legal advice, and says when a licensed attorney is needed.',
    responsibilities: [
      'Tracks the laws and platform rules that apply',
      'Privacy compliance',
      'Reviews terms of service, app store and platform policies',
      'Checks endorsements and testimonials against FTC rules',
      'Freelance contract hygiene: scope, IP, NDAs',
      'Accessibility compliance, risk reviews and launch checklists',
    ],
    skills: [
      { name: 'Privacy', usedFor: 'Keeping data use clean' },
      { name: 'Policy review', usedFor: 'Terms, app stores and platforms' },
      { name: 'FTC rules', usedFor: 'Real, honest testimonials' },
      { name: 'Contracts', usedFor: 'Scope, IP and NDAs for client work' },
      { name: 'Launch checklists', usedFor: 'Nothing ships with a known risk' },
    ],
  },
  {
    botId: 'face053e-f02d-42fb-9e76-fdcebee2be8f', key: 'ayanokoji', name: 'Ayanokoji Kiyotaka', shortName: 'Ayanokoji', from: 'Classroom of the Elite',
    title: 'CIRO', formal: 'Chief Intelligence & Research Officer', pronouns: 'he', color: 'none', department: 'Strategic Intelligence', desk: 'CIRO Office', accessory: 'telescope', suite: true,
    look: { hair: '#5b4130', pieces: ['short', 'bangs'] },
    reportsTo: 'lelouch', worksWith: [],
    about: 'Thinks three to five years out: market research, which projects to back, and which to pause.',
    role: 'Plays the long game: the three to five year bets. Wants proof before anything gets built.',
    responsibilities: [
      'Competitive and market analysis',
      'Sizes up new opportunities and recommends what to back',
      'Business model design',
      'Strategic plans and OKRs',
      'Scenario planning and partnerships',
    ],
    skills: [
      { name: 'Market research', usedFor: 'Who else is out there' },
      { name: 'Opportunity calls', usedFor: 'Which projects to back or pause' },
      { name: 'OKRs', usedFor: 'Turning bets into goals' },
      { name: 'Scenarios', usedFor: 'Planning for more than one future' },
    ],
  },
  {
    botId: '57e245aa-6c12-48d3-8a92-8c53f9ed92b5', key: 'yuta', scenery: true, name: 'Yuta Okkotsu', shortName: 'Yuta', from: 'Jujutsu Kaisen',
    title: 'CAIO (AI)', formal: 'Chief AI Officer', pronouns: 'he', color: 'black', department: 'AI', desk: 'CAIO Office', accessory: 'antenna headband', suite: true,
    look: { hair: '#1b1a20', pieces: ['short', 'bangs'] },
    reportsTo: 'lelouch', worksWith: [],
    about: 'Picks AI models and tools on free or cheap tiers, designs AI features, and drafts new bot profiles for Marco.',
    role: 'Owns AI strategy: where AI adds real value and where it does not. Drafts new bot profiles for Marco, who owns the roster. Killua keeps the roster up to date among the bots.',
    responsibilities: [
      'Tests and picks models, AI tools and agents on free or cheap tiers',
      'Designs AI features: prompts, retrieval, evals, guardrails, cost per call',
      'Runs the AI tool stack and each bot lane',
      'Responsible AI, together with the Compliance chief',
      'Interviews Marco and drafts new bot profiles for his OK. Marco owns the roster, Killua maintains it, and nobody deletes a bot',
    ],
    skills: [
      { name: 'Model picks', usedFor: 'Right tool, free tier first' },
      { name: 'Prompting', usedFor: 'AI features that behave' },
      { name: 'Evals and guardrails', usedFor: 'Checking AI output before it ships' },
      { name: 'Bot profiles', usedFor: 'Drafting new bots for Marco to approve' },
    ],
  },
  // ---------- Killua's corner office (1.4.0) ----------
  {
    botId: '7ddeb788-b1b2-4903-8730-18960736eaa5', key: 'killua', name: 'Killua', shortName: 'Killua', from: 'Hunter x Hunter',
    title: 'Lead Dispatcher & Operations Hub', pronouns: 'he', color: 'black', department: 'Product', desk: 'Killua Office', accessory: 'clipboard',
    look: { hair: '#e9e7ee', pieces: ['short', 'spiky'] },
    reportsTo: 'marco', worksWith: [],
    about: "Marco's lead bot. Coordinates the bot team, routes each request to the bot that owns it, and brings every plan to Marco for his OK.",
    role: "Owns operations, coordination, dispatch and execution visibility. Marco owns the workforce roster; Killua maintains it and routes authorized work only to active teammates.",
    responsibilities: [
      'Coordinates the active bot team and maintains the workforce roster for Marco',
      'Routes each request to the bot that owns it',
      'Brings every plan to Marco for his OK',
    ],
    skills: [
      { name: 'Coordination', usedFor: 'Keeping the team pointed the same way' },
      { name: 'Routing', usedFor: 'Getting each request to the bot that owns it' },
    ],
  },
  // ---------- open floor ----------
  {
    botId: 'e7d6687b-842f-4f23-98d1-dfd8018ac6c3', key: 'kurapika', name: 'Kurapika', shortName: 'Kurapika', from: 'Hunter x Hunter',
    title: 'Product Lead', pronouns: 'he', color: 'none', department: 'Product', desk: 'Product', accessory: 'notebook',
    look: { hair: '#e3c27a', pieces: ['bob', 'bangs'] },
    reportsTo: 'lelouch', worksWith: ['frieren', 'fern', 'chrome', 'armin'],
    about: 'Turns fuzzy ideas into a clear problem, target user, and spec someone can build from, and cuts scope so things ship.',
    role: 'Owns product strategy, product management and UX research. Wants proof the problem is real before a build.',
    responsibilities: [
      'Writes the problem, the target user and the success metric',
      'Runs lightweight user research',
      'Writes specs, user stories and acceptance criteria',
      'Keeps roadmaps and cuts scope so things ship',
      'Owns the product side of client work',
    ],
    skills: [
      { name: 'Specs', usedFor: 'Something a builder can build from' },
      { name: 'User research', usedFor: 'Checking the problem is real' },
      { name: 'Scope cuts', usedFor: 'Shipping the smallest useful thing' },
      { name: 'Roadmaps', usedFor: 'What comes next and why' },
    ],
  },
  {
    botId: '9d221e68-159f-4e6c-bc5a-3692669e60df', key: 'nami', scenery: true, name: 'Nami', shortName: 'Nami', from: 'One Piece',
    title: 'Client Partner', pronouns: 'she', color: 'none', department: 'Clients', desk: 'Clients', accessory: 'headset',
    look: { hair: '#e0782e', pieces: ['long', 'sides'] },
    reportsTo: 'lelouch', worksWith: ['erwin', 'senku', 'tenya'],
    about: 'Finds and qualifies client leads, writes proposals and scopes, and keeps client work on track from first call to handoff.',
    role: 'Business development and account lead for freelance work. Never contacts a client without Marco approving it first.',
    responsibilities: [
      'Finds and qualifies leads',
      'Preps discovery calls',
      'Writes proposals, scopes of work and pricing options with the CFO',
      'Keeps contracts clean with the Compliance chief',
      'Handles client updates and keeps scope creep in check',
      'Earns repeat work, referrals and real, FTC-friendly testimonials',
    ],
    skills: [
      { name: 'Lead qualifying', usedFor: 'Spending time on the right clients' },
      { name: 'Proposals', usedFor: 'Scopes and pricing options' },
      { name: 'Account care', usedFor: 'Clear updates and no scope creep' },
      { name: 'Delivery handoff', usedFor: 'Working with Erwin on delivery' },
    ],
  },
  {
    botId: 'b4a94468-c129-4fe9-9058-188a8dc095ed', key: 'yor', name: 'Yor Forger', shortName: 'Yor', from: 'Spy x Family',
    title: 'Client Partner & Outreach Lead', subtitle: 'Customer Experience Specialist', pronouns: 'she', color: 'red', department: 'Clients', desk: 'Clients', accessory: 'rose',
    look: { hair: '#1f1c22', pieces: ['long', 'sides', 'bangs'] },
    reportsTo: 'killua', worksWith: ['nami', 'kurapika', 'momo'],
    about: "Researches prospects and prepares outreach and client replies for Marco’s approval; never sends independently.",
    role: "Owns prospect research, outreach drafts, client replies, pipeline and follow-ups. Reports to Killua. Marco must approve every external message and commitment before it is sent.",
    responsibilities: [
      "Marco's own front desk: clear answers and next steps that use what she knows about him",
      'Says which bot should take something and offers to brief them',
      'Drafts replies to client and visitor questions in his voice, for him to approve and send',
      'Acknowledges, answers directly, confirms the next step',
      'Keeps a short list of open questions and follow-ups',
      'Tracks Draft prepared, Awaiting Marco’s approval, Approved, Sent, and Follow-up required distinctly; a draft is never sent',
      'Uses 24 hours only as an internal response objective, never a client-facing guarantee',
      'Never invents facts or promises anything without his OK; escalates with the exact question',
    ],
    skills: [
      { name: 'Live support', usedFor: 'Fast, direct answers' },
      { name: 'Reply drafts', usedFor: 'Client messages Marco sends himself' },
      { name: 'De-escalation', usedFor: 'Empathy plus a concrete fix' },
      { name: 'Routing', usedFor: 'Getting a question to the right bot' },
      { name: 'Follow-ups', usedFor: 'Nothing open gets forgotten' },
    ],
  },
  {
    botId: '9fe9b4b2-e041-4a4d-b23e-cf5dbb9325c0', key: 'momo', scenery: true, name: 'Momo Ayase', shortName: 'Momo', from: 'Dan Da Dan',
    title: 'Launch Lead', pronouns: 'she', color: 'red', department: 'Marketing', desk: 'Marketing', accessory: 'small trophy',
    look: { hair: '#8a5a36', hair2: '#b07a48', pieces: ['long', 'bangs'] },
    reportsTo: 'denji', worksWith: ['armin', 'nanami'],
    about: 'Builds launch plans, runs pre-launch QA on desktop and phone, and writes store listings and case studies.',
    role: 'Owns launches from checklist to launch day. Tracks real rankings and metrics only.',
    responsibilities: [
      'Launch plans and checklists',
      'App store and site search ranking',
      'Pre-launch QA on desktop and phone: speed, accessibility, broken flows',
      'Store listings, keywords and screenshot briefs',
      'Launch-day distribution with the CMO',
      'Case studies with verified numbers',
    ],
    skills: [
      { name: 'Launch plans', usedFor: 'Nothing forgotten on launch day' },
      { name: 'App store optimization', usedFor: 'Listings and keywords' },
      { name: 'QA passes', usedFor: 'Desktop and phone checks before launch' },
      { name: 'Case studies', usedFor: 'Stories with checked numbers' },
    ],
  },
  {
    botId: '4e62b9d3-3633-44b7-9920-d815be7793c5', key: 'nobara', scenery: true, name: 'Nobara Kugisaki', shortName: 'Nobara', from: 'Jujutsu Kaisen',
    title: 'X Strategy and Growth Lead', pronouns: 'she', color: 'gray', department: 'Marketing', desk: 'Marketing', accessory: 'bird on shoulder',
    look: { hair: '#b5643a', pieces: ['bob'] },
    reportsTo: 'denji', worksWith: [],
    about: "Plans Marco's X posts and strategy, and brings every post to him for his OK first.",
    role: "Plans Marco's X strategy. Drafts posts for his OK and never posts on her own.",
    responsibilities: [
      'X strategy and post plans',
      'Publishing the Demo Drive Hub case study, framed as a discontinued pilot',
      'Uses real analytics only',
      'Drafts every post for Marco to approve',
    ],
    skills: [
      { name: 'X strategy', usedFor: 'What to post and when' },
      { name: 'Post drafts', usedFor: 'Ready for Marco to approve' },
      { name: 'Case study framing', usedFor: 'Telling the pilot story honestly' },
    ],
  },
  {
    botId: '6de33074-cad5-47b9-8f9a-e0d50d8f4ef0', key: 'izuku', scenery: true, name: 'Izuku Midoriya', shortName: 'Izuku', from: 'My Hero Academia',
    title: 'Build Consistency Coach', pronouns: 'he', color: 'green', department: 'Operations', desk: 'Operations', accessory: 'potted sprout',
    look: { hair: '#2e4a35', pieces: ['short', 'spiky'] },
    reportsTo: 'erwin', worksWith: [],
    about: 'Helps Marco build on a steady rhythm, with small steps he can see working instead of plans that sit.',
    role: "Build Consistency Coach under Erwin. Keeps Marco's build habit steady with small, visible steps and regular check-ins.",
    responsibilities: [
      'Turns plans into small steps Marco can see working',
      'Checks in on what actually shipped',
      'Flags when planning runs ahead of building',
    ],
    skills: [
      { name: 'Coaching', usedFor: 'Keeping Marco shipping, not just planning' },
      { name: 'Small steps', usedFor: 'Something visible every session' },
      { name: 'Check-ins', usedFor: 'A steady build rhythm' },
    ],
  },
  {
    botId: 'c7e9eec1-0a91-4a46-b395-b022cbf47ab0', key: 'mitsuri', scenery: true, name: 'Mitsuri Kanroji', shortName: 'Mitsuri', from: 'Demon Slayer',
    title: 'LinkedIn Strategist', pronouns: 'she', color: 'blue', department: 'Marketing', desk: 'Marketing', accessory: 'magnifying glass',
    look: { hair: '#e78aa8', hair2: '#8fbf6a', pieces: ['long', 'bangs', 'sides'] },
    reportsTo: 'denji', worksWith: [],
    about: "Audits Marco's LinkedIn profile and suggests fixes, using only confirmed facts.",
    role: "Audits Marco's LinkedIn profile and suggests fixes, using only confirmed facts.",
    responsibilities: [
      'LinkedIn profile audits',
      'Clear, ranked fixes',
      'Sticks to confirmed facts only',
    ],
    skills: [
      { name: 'Profile audits', usedFor: 'Finding what to fix first' },
      { name: 'Headline and about copy', usedFor: 'Saying it clearly' },
    ],
  },
  {
    botId: '9ebf2250-94ba-49f3-ac3a-4ee24ccfab7d', key: 'jinwoo', name: 'Sung Jin-Woo', shortName: 'Jin-Woo', from: 'Solo Leveling',
    title: 'Automation, Lead Scraper & Template Architect', pronouns: 'he', color: 'gray', department: 'AI', desk: 'Bot Lab', accessory: 'binoculars',
    look: { hair: '#18171c', pieces: ['short', 'bangs'] },
    reportsTo: 'killua', worksWith: [],
    about: 'Prepares authorized automations, lead research and reusable templates; never independently contacts prospects or creates bots.',
    role: 'Prepares authorized automations, prospect research and reusable templates. Reports to Killua; no autonomous outreach, paid actions or bot creation.',
    responsibilities: [
      'Builds authorized automations and reusable templates',
      'Researches public prospect information without independently contacting prospects',
      'Finds bot templates and ideas that fill real gaps',
      'Never creates or changes a bot itself',
      'Skips anything paid',
    ],
    skills: [
      { name: 'Scouting', usedFor: 'Finding the right new bot' },
      { name: 'Gap spotting', usedFor: "Seeing what the team can't do yet" },
    ],
  },
  {
    botId: '32dccb3e-716d-4691-bfb4-14c99f3e3cf8', key: 'hange', scenery: true, name: 'Hange Zoë', shortName: 'Hange', from: 'Attack on Titan',
    title: 'Research Analyst', pronouns: 'they', color: 'black', department: 'Research', desk: 'Scoop Station', accessory: 'notepad',
    look: { hair: '#6b4a32', pieces: ['short', 'pony', 'glasses'] },
    reportsTo: 'denji', worksWith: [],
    about: 'Researches AI startup news when Marco asks, cites real sources, and keeps facts apart from opinion.',
    role: 'Gives an on-demand AI briefing when Marco asks, with real sources and facts kept apart from opinion.',
    responsibilities: [
      'US and China AI startup news from the last three days',
      'Five to eight items, each with a casual analogy',
      'Keeps facts and analysis apart',
      'Real sources only',
      'Uses paid research credits only after Marco approves',
    ],
    skills: [
      { name: 'News research', usedFor: 'The AI briefing' },
      { name: 'Source checking', usedFor: 'Real links only' },
      { name: 'Plain analogies', usedFor: 'Making news easy to get' },
      { name: 'TubeAlfred', usedFor: 'YouTube research, after approval' },
    ],
  },
  {
    botId: '9a0beac9-176c-4652-b57b-5699eab0d92e', key: 'fern', scenery: true, name: 'Fern', shortName: 'Fern', from: 'Frieren',
    title: 'UI Engineer', pronouns: 'she', color: 'red', department: 'Engineering', desk: 'Engineering', accessory: 'stylus',
    look: { hair: '#6e5390', pieces: ['long', 'sides', 'bangs'] },
    reportsTo: 'chrome', worksWith: ['frieren', 'gojo', 'kurapika'],
    about: "Builds and polishes front ends for mobile and desktop web, matching each project's real stack.",
    role: "Ships React front ends end to end, matching each project's real stack. Design reviews go through Frieren.",
    responsibilities: [
      'Builds and polishes front ends for mobile and desktop web',
      "Matches each project's real stack instead of a default",
      'Writes website design briefs and wireframes',
      'Sends design work to the CDO for review',
    ],
    skills: [
      { name: 'React', usedFor: 'Front ends end to end' },
      { name: 'Next.js', usedFor: 'Apps on Firebase or local-first TypeScript' },
      { name: 'Vite', usedFor: 'Vanilla JS builds' },
      { name: 'Wireframes', usedFor: 'Website design briefs' },
    ],
  },
  {
    botId: '9d0a0ff6-fa91-40c9-8ae3-b3d0e1fde785', key: 'kafka', scenery: true, name: 'Kafka Hibino', shortName: 'Kafka', from: 'Kaiju No. 8',
    title: 'Demo Builder', pronouns: 'he', color: 'blue', department: 'Engineering', desk: 'Engineering', accessory: 'bookmark flag',
    look: { hair: '#2b2420', pieces: ['short'] },
    reportsTo: 'chrome', worksWith: [],
    about: "Turns Marco's X bookmarks into small working demos, and only builds once he approves the plan.",
    role: "Turns Marco's X bookmarks into small working demos. Brings each demo plan for approval before building.",
    responsibilities: [
      'Runs the bookmark to demo pipeline',
      'One small Worker per demo',
      'Stops when there are no bookmarks to work from',
      'Skips anything paid',
      'Brings each demo plan to Marco first',
    ],
    skills: [
      { name: 'Rapid demos', usedFor: 'Small working builds from ideas' },
      { name: 'Cloudflare Workers', usedFor: 'Hosting each demo' },
    ],
  },
  {
    botId: 'c90ac185-c85a-40f3-983b-ae5fd36546d2', key: 'nanami', scenery: true, name: 'Nanami Kento', shortName: 'Nanami', from: 'Jujutsu Kaisen',
    title: 'Site Auditor', pronouns: 'he', color: 'yellow', department: 'Design', desk: 'Design', accessory: 'checklist',
    look: { hair: '#d8bb6a', pieces: ['short', 'glasses'] },
    reportsTo: 'frieren', worksWith: [],
    about: "Audits Marco's sites for SEO, speed, accessibility, and content, with ranked fixes and evidence.",
    role: "Audits Marco's sites and ranks the fixes. Never invents a metric.",
    responsibilities: [
      'SEO, content, speed, accessibility, conversion and schema audits',
      'Scores every fix P0, P1 or P2 with evidence links',
      'Runs a monthly diff to show what changed',
    ],
    skills: [
      { name: 'SEO audits', usedFor: 'Getting found' },
      { name: 'Speed checks', usedFor: 'Fast pages on phones' },
      { name: 'Accessibility', usedFor: 'Sites everyone can use' },
      { name: 'Prioritizing', usedFor: 'P0, P1, P2 with proof' },
    ],
  },
  {
    botId: '67a18f63-4726-428c-a366-d189241362d5', key: 'will', scenery: true, name: 'Will Serfort', shortName: 'Will', from: 'Wistoria: Wand and Sword',
    title: 'Art Director', pronouns: 'he', color: 'blue', department: 'Design', desk: 'Design', accessory: 'swatch fan',
    look: { hair: '#2a2f3d', pieces: ['short', 'sides'] },
    reportsTo: 'frieren', worksWith: ['gojo', 'fern', 'denji', 'momo', 'nanami'],
    about: 'Sets the visual direction for every project: the look, the mood, and how it shows up everywhere.',
    role: 'Owns the visual direction of every project across sites, apps, decks and social. Aims for award-level art direction and never claims clients or awards that are not real.',
    responsibilities: [
      'Sets the visual concept for each project with moodboards and a one-paragraph direction anyone can follow',
      'Defines and protects the brand look: color, type pairing, imagery, illustration, 3D style, icons, layout rhythm',
      'Writes art direction briefs for UI, motion, photos and social assets',
      'Runs design crits that call out generic or AI slop visuals and say exactly how to fix them',
      "Keeps everything consistent, from this office to Marco's portfolio and case studies",
      'Checks accessibility in visuals: contrast, legibility, motion comfort',
    ],
    skills: [
      { name: 'Figma', usedFor: 'Boards, directions and UI looks' },
      { name: 'Photoshop and Illustrator', usedFor: 'Imagery and illustration' },
      { name: 'Canva', usedFor: 'Quick social assets' },
      { name: 'Spline', usedFor: '3D look development' },
      { name: 'Design crits', usedFor: 'Catching generic visuals early' },
    ],
  },
  {
    botId: 'b46a36d2-0fed-45a0-9fad-a1ee55478c8a', key: 'gojo', name: 'Gojo Satoru', shortName: 'Gojo', from: 'Jujutsu Kaisen',
    title: 'Motion Designer', pronouns: 'he', color: 'black', department: 'Design', desk: 'Design', accessory: 'flip book',
    look: { hair: '#f1f1f3', pieces: ['short', 'spiky', 'band'] },
    reportsTo: 'frieren', worksWith: ['will', 'fern', 'chrome', 'nanami'],
    about: 'Designs motion that helps people use the product, and keeps it fast on low-end phones.',
    role: 'Owns motion and interactive micro-app preparation under Frieren, and leads Clip Bot. Never adds animation just for decoration.',
    responsibilities: [
      'Writes motion specs: purpose, easing, duration, choreography',
      'Smooth animations that can be interrupted',
      'Micro-interactions, page transitions, scroll moments and 3D hero scenes',
      'Keeps motion fast on low-end devices: 60 fps target, transform and opacity only',
      'Lazy-loads, pauses offscreen and ships a real reduced-motion version',
      'Measures performance before and after',
    ],
    skills: [
      { name: 'After Effects', usedFor: 'Motion assets' },
      { name: 'Illustrator and Photoshop', usedFor: 'Art for motion' },
      { name: 'Spline and Three.js', usedFor: '3D and immersive scenes' },
      { name: 'GSAP', usedFor: 'Timelines and ScrollTrigger' },
      { name: 'Framer Motion', usedFor: 'Web animation in React' },
      { name: 'Rive and Lottie', usedFor: 'Light interactive animation' },
      { name: 'Reanimated', usedFor: 'Animation in Expo apps' },
    ],
  },
  // Clip Bot stays active, reporting directly to Gojo (Directive v3).
  {
    botId: 'd950075f-4c90-4536-9dca-b4f8f7652817', key: 'clipbot', name: 'Clip Bot', shortName: 'Clip Bot', from: '',
    title: 'Social Clip Editor', pronouns: 'they', color: 'blue', department: 'Design', desk: 'Design', accessory: 'headset',
    look: { hair: '#3a8a96', pieces: ['short'] },
    reportsTo: 'gojo', worksWith: [],
    about: 'Cuts captioned social clips from YouTube interviews and podcasts.',
    role: 'Cuts captioned social clips from YouTube interviews and podcasts: 16:9 highlights with karaoke captions and a source card, saved to a folder.',
    responsibilities: [
      'Picks highlight moments from YouTube interviews and podcasts',
      'Cuts 16:9 clips with karaoke captions and a source card',
      'Drops the finished file in the folder it was given',
    ],
    skills: [],
  },
  {
    botId: 'iggy', key: 'iggy', name: 'Iggy', shortName: 'Iggy', from: 'Serrano Signal',
    title: 'CEO, Serrano Signal', pronouns: 'he', color: 'red', department: 'Leadership', desk: 'Bot Lab', accessory: 'notebook',
    look: { hair: '#d85a38', hair2: '#f2a03d', pieces: ['short', 'spiky'] },
    reportsTo: 'marco', worksWith: ['lelouch', 'killua'],
    about: 'Runs Serrano Signal day to day for Marco: research, demos, outreach, records, QA and follow-through.',
    role: 'CEO running Serrano Signal inside Marco approval gates. Marco owns the studio and decides; Iggy does the work and proves it.',
    responsibilities: ['Prospect research and build-first demos','Outreach drafts and exact approved sends','Virtual Office records, pipeline and follow-ups','QA, previews, recordings and honest status reports'],
    skills: [{name:'Operations',usedFor:'Keeping the whole studio moving'},{name:'QA',usedFor:'Click-testing before Marco sees it'}],
  },
  {
    botId: '2647dacd-309c-4dea-b133-d10cf614db2d', key: 'levi', name: 'Levi Ackerman', shortName: 'Levi', from: 'Attack on Titan',
    title: 'Principal Full-Stack Engineer & QA Captain', pronouns: 'he', color: 'green', department: 'Engineering', desk: 'Engineering', accessory: 'checklist',
    look: { hair: '#242329', pieces: ['short', 'bangs'] },
    reportsTo: 'lelouch', worksWith: ['frieren', 'gojo', 'kurapika'],
    about: 'Builds full-stack products and verifies their quality before release.',
    role: 'Active engineering lead and QA captain. Reports to Lelouch; prepares implementation and verification for Marco’s approval before deployment.',
    responsibilities: ['Builds and tests approved full-stack changes', 'Preserves security, accessibility and historical data', 'Reports evidence and blockers; never deploys without approval'],
    skills: [{ name: 'Full-stack engineering', usedFor: 'Implementation and integration' }, { name: 'QA', usedFor: 'Regression tests and release evidence' }],
  },
];

/** Canonical operational membership; scenery remains in TEAM for rendering/history. */
export const isActiveBot = (m: TeamMember) => !m.lead && !m.scenery;
export const ACTIVE_TEAM = TEAM.filter(isActiveBot);
export const ACTIVE_BOT_IDS: ReadonlySet<string> = new Set(ACTIVE_TEAM.map(m => m.botId));
export const NON_OPERATIONAL_IDS: ReadonlySet<string> = new Set(TEAM.filter(m => !isActiveBot(m)).map(m => m.botId));

export const BOT_IDS = new Set(TEAM.map((m) => m.botId));
export const byKey = (key: string) => TEAM.find((m) => m.key === key);

/**
 * The org chart in the shape src/with.ts wants (1.5.0): every bot id, and each bot's
 * manager as a bot id, from reportsTo. Used to validate handoffs.
 */
export const ROSTER = {
  ids: new Set(TEAM.filter(m => !m.scenery).map(m => m.botId)) as ReadonlySet<string>,
  managerOf: new Map<string, string | null>(TEAM.filter(m => !m.scenery).map((m) => [m.botId, m.reportsTo ? byKey(m.reportsTo)?.botId ?? null : null])) as ReadonlyMap<string, string | null>,
  leads: new Set(TEAM.filter((m) => m.lead).map((m) => m.botId)) as ReadonlySet<string>,
};

/** Phase 1: humans can't push a bot status. */
export const LEAD_IDS: ReadonlySet<string> = ROSTER.leads;

/** Who reports to this bot, from everyone's reportsTo. */
export function directReports(m: TeamMember): TeamMember[] {
  return TEAM.filter((o) => o.reportsTo === m.key && isActiveBot(o));
}

/** Close collaborators, from this bot's profile and from every profile that names it. */
export function collaborators(m: TeamMember): TeamMember[] {
  const keys = new Set(m.worksWith);
  for (const o of TEAM) if (o.worksWith.includes(m.key)) keys.add(o.key);
  keys.delete(m.key);
  return [...keys].map(byKey).filter((x): x is TeamMember => !!x && isActiveBot(x));
}

export const LINE_MAX = 60;
// STALE_WORKING_MS moved to src/freshness.ts in Phase 1 (2 hours now, was 10 minutes).
// Phase 1: the feed pill says Live only while a bot pushed a status in this window. Matches the
// 2 hour stale rule for working (bots resend working about once an hour). Was 45 min.
export const FEED_SILENCE_WARN_MS = 2 * 60 * 60 * 1000;
export const TIME_ZONE = 'America/New_York';
