// 3.0.2: Serrano Signal proposals. Pure model shared by the page, the Worker and the
// tests (scripts/test-proposal.mjs). No imports, so plain node can load it with type
// stripping. Mirrors proposal v5.2 exactly (see the proposal-system AGENT-INSTRUCTIONS):
// prices, scope, timelines, call windows and terms live here and nowhere else, and a
// generated proposal is always a draft for Marco to approve. Nothing here sends anything.
//
// Rules that live here and nowhere else:
// - Money is integer cents. The three sprints are fixed price; the only discount is the
//   $400 founding Discovery rate for the first 3 clients, and it can only be set when
//   Marco has confirmed a founding slot for this prospect (foundingConfirmed).
// - Validation is strict: unknown keys, wrong types, over-long text and bracket
//   placeholders are refused, never silently trimmed into shape.
// - Metrics are optional, but a metric that is present needs all four fields, and they
//   must be real numbers the prospect provided or published. No metrics, no table.
// - renderProposalHtml keeps the 3-sprint comparison table and only the selected
//   sprint's detail section, escapes every piece of user text, and throws if a bracket
//   placeholder survives into the output.
import { cleanIntl, convertWallTime, currencyOr, formatCurrencyMinor, type Currency } from './intl.ts';
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const err = (error: string): Result<never> => ({ ok: false, error });

export const SPRINT_IDS = ['discovery', 'design', 'launch'] as const;
export type SprintId = (typeof SPRINT_IDS)[number];

export interface Sprint {
  id: SprintId;
  name: string;
  priceCents: number;
  /** Discovery only: the founding rate for the first 3 clients. Null on the others. */
  foundingPriceCents: number | null;
  timeline: string;
  bestFor: string;
  summary: string;
  included: readonly string[];
  notIncluded: string;
  deliverables: readonly string[];
  format: string;
}

export const SPRINTS: Record<SprintId, Sprint> = {
  discovery: {
    id: 'discovery',
    name: 'Discovery Sprint',
    priceCents: 60000,
    foundingPriceCents: 40000,
    timeline: '7 to 10 calendar days',
    bestFor: 'Products, internal workflows, or funnels getting traffic but losing people to confusion or friction.',
    summary: 'A fast, practical audit showing exactly where real users hesitate, where marketing leaks, and what to fix first, with a clickable working preview of the key fix.',
    included: [
      '30-minute kickoff call to align on goals, audience, and current blockers.',
      'Full product, workflow, or landing page teardown highlighting high-friction steps.',
      'Marketing audit: local SEO check (Google profile, reviews, and service-area presence), funnel leak map, and a data snapshot where data is visible (unknowns labeled, never invented).',
      '3 ranked growth moves from the marketing audit, ordered by likely impact and effort.',
      'Clickable working preview of the key fix (one core fix or flow; sample data labeled). The preview shows the fix working; it is not a finished rebuild.',
      'Prioritized fix list ranked by conversion impact and effort (Now / Next / Later).',
      'Actionable v1 redesign or implementation plan.',
      '30-minute readout call walking through every finding and concrete next step.',
      'One consolidated revision round on the findings and prioritized fix list (one grouped set of feedback).',
    ],
    notIncluded: 'High-fidelity UI design, production backend, payments, a full-site build, custom code engineering, or ongoing A/B testing (available as a follow-on sprint). The working preview uses labeled sample data and does not submit real bookings or payments.',
    deliverables: [
      'Friction and flow teardown',
      'Marketing audit: local SEO check, funnel leak map, visible-data snapshot, 3 ranked growth moves',
      'Clickable working preview of the key fix (sample data labeled)',
      'Prioritized fix list (Now / Next / Later)',
      'v1 redesign or implementation plan',
      '30-minute readout call',
    ],
    format: 'PDF + Notion doc + Loom walkthrough',
  },
  design: {
    id: 'design',
    name: 'Design Sprint',
    priceCents: 150000,
    foundingPriceCents: null,
    timeline: '14 to 21 calendar days',
    bestFor: 'Teams ready to redesign 1 core user flow or 1 high-stakes landing page in Figma.',
    summary: 'Turn one confusing core flow or landing page into a clear, tested, developer-ready Figma experience.',
    included: [
      'User flow mapping and wireframes for 1 core user flow (up to 6 to 8 screens) OR 1 primary landing page (up to 8 sections).',
      'High-fidelity desktop and mobile UI designs in Figma using your existing brand assets.',
      'Interactive clickable prototype so you can test the experience before building.',
      'Strategic copy direction and microcopy for headlines, buttons, forms, and friction points.',
      'Clean, developer-ready Figma handoff with component notes and spacing specs.',
      'GA4 analytics habit: booking and contact conversion events specified for the scoped flow, baseline recorded before changes, and a monthly data snapshot added to your client record.',
      'One consolidated revision round (one grouped batch of feedback).',
    ],
    notIncluded: 'Custom software engineering, backend architecture, native app store builds, or multi-page builds beyond the scoped flow.',
    deliverables: [
      'User flow map and wireframes for the scoped flow or landing page',
      'High-fidelity desktop and mobile UI',
      'Interactive clickable prototype',
      'Copy direction and microcopy',
      'Developer handoff notes (components and spacing)',
      'GA4 booking/contact conversion event spec, recorded baseline, monthly data snapshot in client record',
    ],
    format: 'Interactive Figma file + handoff notes',
  },
  launch: {
    id: 'launch',
    name: 'Launch Sprint',
    priceCents: 90000,
    foundingPriceCents: null,
    timeline: '14 calendar days',
    bestFor: 'Founders and small businesses ready to clarify positioning, landing page copy, and conversion tracking.',
    summary: 'Tighten your message, rewrite your landing page for clarity, and ship a focused launch push with real tracking.',
    included: [
      '1 positioning brief with a clear 10-second value proposition.',
      '1 full conversion-focused landing page copy document (wireframe-ready).',
      '10 ready-to-publish launch post drafts (5 LinkedIn posts and 5 X posts) written in your voice, plus a posting schedule.',
      'GA4 analytics setup with up to 3 core conversion events configured and verified, including booking and contact conversions where they apply.',
      'Analytics baseline recorded at launch and a monthly data snapshot added to your client record.',
      'One consolidated revision round on copy and post drafts.',
    ],
    notIncluded: 'Paid ad budget management, daily community management, influencer campaigns, or ongoing social media posting.',
    deliverables: [
      'Positioning brief',
      'Landing page copy document',
      '10 launch post drafts (5 LinkedIn, 5 X) + posting schedule',
      'GA4 setup with up to 3 core conversion events (booking/contact included where they apply)',
      'Recorded analytics baseline and monthly data snapshot in client record',
    ],
    format: 'Notion / Google Doc + live GA4 events',
  },
};

/** The founding Discovery rate is for the first 3 clients, and only with Marco's OK. */
export const FOUNDING_SLOTS = 3;
/** Credit toward a Design Sprint booked within 30 days of completing Discovery. */
export const UPGRADE_CREDIT_CENTS = 40000;
export const UPGRADE_CREDIT_DAYS = 30;
/** A proposal is valid for 30 days from its date. */
export const PROPOSAL_VALID_DAYS = 30;

export const STUDIO_EMAIL = 'hello@serranosignal.com';
export const BOOKING_URL = 'https://calendly.com/mhmjay15/30min';
export const CALL_WINDOWS = 'Sundays and Mondays, plus Tuesdays through Saturdays after 8:00 PM ET, by appointment';
export const ASYNC_WINDOWS = 'Async work runs Tuesdays through Saturdays, and I reply within 1 business day';

export const PROPOSAL_STATUSES = ['draft', 'changes-requested', 'approved', 'sent'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/**
 * A draft must be approved before it can be sent, and an approved draft can go back
 * to draft for edits. Sent is terminal: what went out stays on record as sent.
 */
export const PROPOSAL_TRANSITIONS: Record<ProposalStatus, readonly ProposalStatus[]> = {
  draft: ['approved', 'changes-requested'],
  'changes-requested': ['approved', 'draft'],
  approved: ['sent', 'draft'],
  sent: [],
};
export const canTransitionProposal = (from: ProposalStatus, to: ProposalStatus): boolean =>
  PROPOSAL_TRANSITIONS[from].includes(to);

export interface ProposalMetric {
  metric: string;
  baseline: string;
  target: string;
  measuredBy: string;
}

export interface ProposalInput {
  /** The dashboard prospect this proposal is for (manual or synced key). */
  prospectKey: string;
  clientName: string;
  company: string | null;
  projectName: string;
  /** The friction in one sentence, in the client's own words where possible. */
  coreProblem: string;
  problemDetail: string;
  sprint: SprintId;
  /** The $400 founding Discovery rate. Discovery only, first 3 clients. */
  founding: boolean;
  /** Marco confirmed a founding slot is open for this prospect. Required if founding. */
  foundingConfirmed: boolean;
  successOutcome: string;
  primaryOutcome: string;
  operationalOutcome: string;
  measurementOutcome: string;
  /** Real baseline/target numbers only. Empty means the metrics table is omitted. */
  metrics: ProposalMetric[];
  /** YYYY-MM-DD the proposal is dated. Valid for 30 days from here. */
  date: string;
  /** The page's own id for this create, so a retry returns the first draft (like taps). */
  clientId: string | null;
  country?:string|null; timezone?:string; currency?:Currency; language?:string; phoneCode?:string|null; addressCountry?:string|null; asyncNote?:string|null;
}

export interface ProposalDraft extends ProposalInput {
  /** Null until the store saves it; a preview draft renders the same either way. */
  id: number | null;
  status: ProposalStatus;
  priceCents: number;
  /** YYYY-MM-DD, date + 30 days. */
  validUntil: string;
  createdAt: number | null;
  updatedAt: number | null;
}

// ---------- dates (ET) ----------

/** A real calendar day between 2000 and 2100, YYYY-MM-DD. */
export function validDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Today in ET as YYYY-MM-DD. The default proposal date runs on this. */
export function etToday(now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

/** A YYYY-MM-DD day plus n days (n may be negative). UTC math, so DST never shifts it. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-12-17" -> "December 17, 2026". Parsed by hand, so no timezone can shift it. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export const proposalValidUntil = (date: string): string => addDays(date, PROPOSAL_VALID_DAYS);

// ---------- price ----------

/**
 * The fixed price for a sprint. The founding rate exists on Discovery only; asking
 * for it anywhere else is a bug, so it throws instead of quietly charging full price.
 */
export function proposalPriceCents(sprint: SprintId, founding: boolean): number {
  const s = SPRINTS[sprint];
  if (!s) throw new Error(`unknown sprint: ${sprint}`);
  if (!founding) return s.priceCents;
  if (s.foundingPriceCents === null) throw new Error(`the founding rate only applies to the Discovery Sprint, not ${s.name}`);
  return s.foundingPriceCents;
}

/** Every sprint is 50% upfront and 50% on delivery. Prices are whole dollars, so it splits clean. */
export const paymentSplit = (priceCents: number): { upfrontCents: number; deliveryCents: number } => ({
  upfrontCents: Math.round(priceCents / 2),
  deliveryCents: priceCents - Math.round(priceCents / 2),
});

/** 150000 -> "$1,500". Whole dollars stay whole; odd cents still show exactly. */
export function formatProposalPrice(cents: number, currency: Currency='USD'): string { if(currency!=='USD') return formatCurrencyMinor(cents,currency);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  const rest = abs % 100;
  return rest ? `${sign}$${dollars}.${String(rest).padStart(2, '0')}` : `${sign}$${dollars}`;
}

// ---------- input validation ----------

const PROSPECT_KEY = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,119}$/;
const CLIENT_ID = /^[A-Za-z0-9_-]{16,64}$/;
const PLACEHOLDER = /\[[^\]\n]+\]/;
const LIMITS = {
  clientName: 80, company: 120, projectName: 120, coreProblem: 300, problemDetail: 1000,
  successOutcome: 300, primaryOutcome: 300, operationalOutcome: 300, measurementOutcome: 300,
  metric: 120, baseline: 80, target: 80, measuredBy: 120,
} as const;
const BLOCK_FIELDS = new Set(['problemDetail']);
export const MAX_METRICS = 6;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function noUnknown(r: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const k of Object.keys(r)) if (!allowed.includes(k)) return `unknown field: ${k}`;
  return null;
}

/** One line of plain text: control and bidi characters become spaces, whitespace collapses. */
function cleanLine(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The problem detail may keep its line breaks; everything else about it is cleaned. */
function cleanBlock(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function textField(r: Record<string, unknown>, field: keyof typeof LIMITS, required: boolean, label: string = field): Result<string | null> {
  const raw = r[field];
  if (raw === undefined || raw === null || raw === '') {
    return required ? err(`${label} is required`) : { ok: true, value: null };
  }
  if (typeof raw !== 'string') return err(`${label} must be text`);
  const max = LIMITS[field];
  if (raw.length > max * 2 + 100) return err(`${label} must be at most ${max} characters`);
  const value = BLOCK_FIELDS.has(field) ? cleanBlock(raw) : cleanLine(raw);
  if (!value) return required ? err(`${label} is required`) : { ok: true, value: null };
  if (value.length > max) return err(`${label} must be at most ${max} characters`);
  if (PLACEHOLDER.test(value)) return err(`${label} still contains a bracket placeholder; write the real text`);
  return { ok: true, value };
}

function metricsField(raw: unknown): Result<ProposalMetric[]> {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return err('metrics must be a list');
  if (raw.length > MAX_METRICS) return err(`metrics must have at most ${MAX_METRICS} rows`);
  const out: ProposalMetric[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!isObj(row)) return err(`metrics[${i}] must be an object with metric, baseline, target and measuredBy`);
    const unknown = noUnknown(row, ['metric', 'baseline', 'target', 'measuredBy']);
    if (unknown) return err(`metrics[${i}]: ${unknown}`);
    const parts: Record<string, string> = {};
    for (const f of ['metric', 'baseline', 'target', 'measuredBy'] as const) {
      const v = textField(row, f, true, `metrics[${i}].${f}`);
      if (!v.ok) return v;
      parts[f] = v.value!;
    }
    out.push(parts as unknown as ProposalMetric);
  }
  return { ok: true, value: out };
}

const FIELDS = [
  'prospectKey', 'clientName', 'company', 'projectName', 'coreProblem', 'problemDetail',
  'sprint', 'founding', 'foundingConfirmed', 'successOutcome', 'primaryOutcome',
  'operationalOutcome', 'measurementOutcome', 'metrics', 'date', 'clientId','country','timezone','currency','language','phoneCode','addressCountry','asyncNote',
] as const;

/**
 * Validate a proposal create body. Date defaults to today ET; company, metrics and
 * clientId are optional. The founding rate needs foundingConfirmed from Marco, and
 * only ever applies to Discovery.
 */
export function parseProposalInput(raw: unknown, now: number = Date.now()): Result<ProposalInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, FIELDS);
  if (unknown) return err(unknown);
  if (typeof raw.prospectKey !== 'string' || !PROSPECT_KEY.test(raw.prospectKey)) {
    return err('prospectKey is required and must be letters, digits, :, - or _');
  }
  const sprint = raw.sprint;
  if (typeof sprint !== 'string' || !(SPRINT_IDS as readonly string[]).includes(sprint)) {
    return err(`sprint must be one of ${SPRINT_IDS.join(', ')}`);
  }
  const founding = raw.founding === undefined ? false : raw.founding;
  const foundingConfirmed = raw.foundingConfirmed === undefined ? false : raw.foundingConfirmed;
  if (typeof founding !== 'boolean') return err('founding must be true or false');
  if (typeof foundingConfirmed !== 'boolean') return err('foundingConfirmed must be true or false');
  if (founding && sprint !== 'discovery') return err('the founding rate only applies to the Discovery Sprint');
  if (founding && !foundingConfirmed) {
    return err('the founding rate needs Marco to confirm a founding slot is open for this prospect (foundingConfirmed)');
  }
  if (!founding && foundingConfirmed) return err('foundingConfirmed only comes with founding: true');
  let date = etToday(now);
  if (raw.date !== undefined && raw.date !== null && raw.date !== '') {
    if (!validDay(raw.date)) return err('date must be a real day, YYYY-MM-DD');
    date = raw.date;
  }
  if (raw.clientId !== undefined && raw.clientId !== null && (typeof raw.clientId !== 'string' || !CLIENT_ID.test(raw.clientId))) {
    return err('clientId must be 16 to 64 letters, digits, - or _');
  }
  const text = {} as Record<string, string | null>;
  for (const f of ['clientName', 'company', 'projectName', 'coreProblem', 'problemDetail',
    'successOutcome', 'primaryOutcome', 'operationalOutcome', 'measurementOutcome'] as const) {
    const v = textField(raw, f, f !== 'company');
    if (!v.ok) return v;
    text[f] = v.value;
  }
  const metrics = metricsField(raw.metrics);
  if (!metrics.ok) return metrics;
  return {
    ok: true,
    value: {
      prospectKey: raw.prospectKey,
      clientName: text.clientName!, company: text.company, projectName: text.projectName!,
      coreProblem: text.coreProblem!, problemDetail: text.problemDetail!,
      sprint: sprint as SprintId, founding, foundingConfirmed,
      successOutcome: text.successOutcome!, primaryOutcome: text.primaryOutcome!,
      operationalOutcome: text.operationalOutcome!, measurementOutcome: text.measurementOutcome!,
      metrics: metrics.value, date,
      clientId: typeof raw.clientId === 'string' ? raw.clientId : null, ...cleanIntl(raw),
    },
  };
}

/** A validated input as an unsaved draft, ready to render as a preview. */
export function createProposalDraft(input: ProposalInput): ProposalDraft {
  return {
    ...input,
    id: null,
    status: 'draft',
    priceCents: proposalPriceCents(input.sprint, input.founding),
    validUntil: proposalValidUntil(input.date),
    createdAt: null,
    updatedAt: null,
  };
}

/** Same-input check for clientId retries on create. */
export const proposalSig = (i: ProposalInput): string => JSON.stringify([
  i.prospectKey, i.clientName, i.company, i.projectName, i.coreProblem, i.problemDetail,
  i.sprint, i.founding, i.foundingConfirmed, i.successOutcome, i.primaryOutcome,
  i.operationalOutcome, i.measurementOutcome, i.metrics, i.date, i.country,i.timezone,i.currency,i.language,i.phoneCode,i.addressCountry,i.asyncNote,
]);

// ---------- rendering ----------

/** Escape user text for HTML text and attribute contexts. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const NOT_DO = [
  'Logo design, full brand identity packages, custom illustrations, or print packaging.',
  'Photography, videography, or complex motion graphics.',
  'Custom full-stack software engineering, backend databases, or ongoing server maintenance.',
  'Paid ad management, daily social media management, or ongoing content retainers.',
  'Legal, compliance, or formal security certification work.',
];

const CSS = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f4f2; color: #1c1c1a; font: 16px/1.55 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  main { max-width: 820px; margin: 0 auto; padding: 48px 40px 64px; background: #fff; }
  header .studio { font-size: 22px; font-weight: 700; letter-spacing: .01em; }
  header .tagline { color: #5c5c58; margin-top: 2px; }
  h1 { font-size: 30px; line-height: 1.2; margin: 36px 0 20px; }
  h2 { font-size: 19px; margin: 40px 0 12px; padding-top: 24px; border-top: 1px solid #e3e3de; }
  h3 { font-size: 16px; margin: 24px 0 8px; }
  p { margin: 0 0 12px; }
  ul { margin: 0 0 12px; padding-left: 22px; }
  li { margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0 16px; font-size: 15px; }
  th, td { text-align: left; vertical-align: top; padding: 9px 12px; border: 1px solid #e3e3de; }
  th { background: #f4f4f2; font-weight: 600; }
  tr.selected td { background: #fdf6ec; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 32px; margin: 0 0 8px; }
  .meta dt { color: #5c5c58; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; }
  .meta dd { margin: 0 0 10px; font-weight: 600; }
  .tag { display: inline-block; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #1c1c1a; color: #fff; border-radius: 999px; padding: 2px 9px; margin-left: 8px; vertical-align: middle; }
  .total { font-size: 20px; font-weight: 700; margin: 16px 0 4px; }
  .note { color: #5c5c58; font-size: 14px; }
  a { color: #1c1c1a; }
  footer { margin-top: 48px; padding-top: 20px; border-top: 1px solid #e3e3de; color: #5c5c58; font-size: 14px; }
  @media (max-width: 640px) {
    main { padding: 28px 20px 44px; }
    h1 { font-size: 26px; }
    table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    th, td { padding: 8px 10px; }
  }
  @media print {
    body { background: #fff; }
    main { max-width: none; padding: 0; }
    h2 { break-after: avoid; }
    table, ul { break-inside: avoid; }
  }
  @page { margin: 18mm 16mm; }
`;

/**
 * The complete standalone proposal document: printable HTML, inline CSS, no scripts
 * and no external assets. Keeps the 3-sprint comparison table and only the selected
 * sprint's detail section. Throws if the stored price disagrees with the sprint, or
 * if any bracket placeholder survives into the output.
 */
export function renderProposalHtml(draft: ProposalDraft): string {
  const sprint = SPRINTS[draft.sprint];
  if (!sprint) throw new Error(`unknown sprint: ${draft.sprint}`);
  const price = proposalPriceCents(draft.sprint, draft.founding);
  if (draft.priceCents !== price) {
    throw new Error(`proposal price ${draft.priceCents} does not match the ${sprint.name} price ${price}`);
  }
  if (!validDay(draft.date)) throw new Error(`proposal date must be a real day, YYYY-MM-DD: ${draft.date}`);
  const validUntil = proposalValidUntil(draft.date);
  const split = paymentSplit(price);
  const e = escapeHtml;
  const preparedFor = draft.company ? `${draft.clientName} / ${draft.company}` : draft.clientName;
  const paragraphs = (s: string) => s.split('\n\n').map((p) => `<p>${e(p).replace(/\n/g, '<br>')}</p>`).join('\n');

  const comparison = SPRINT_IDS.map((id) => {
    const s = SPRINTS[id];
    const investment = s.foundingPriceCents !== null
      ? `${formatProposalPrice(s.priceCents)} (${formatProposalPrice(s.foundingPriceCents)} founding rate for the first ${FOUNDING_SLOTS} clients)`
      : formatProposalPrice(s.priceCents);
    const selected = id === draft.sprint;
    return `<tr${selected ? ' class="selected"' : ''}><td>${e(s.name)}${selected ? '<span class="tag">Selected</span>' : ''}</td>`
      + `<td>${investment}</td><td>${e(s.timeline)}</td><td>${e(s.bestFor)}</td></tr>`;
  }).join('\n');

  const metrics = draft.metrics.length ? `
<h3>How we will measure progress</h3>
<table>
<thead><tr><th>Metric</th><th>Baseline</th><th>Target</th><th>How it is measured</th></tr></thead>
<tbody>
${draft.metrics.map((m) => `<tr><td>${e(m.metric)}</td><td>${e(m.baseline)}</td><td>${e(m.target)}</td><td>${e(m.measuredBy)}</td></tr>`).join('\n')}
</tbody>
</table>` : `
<p>We will confirm the starting numbers together at kickoff, so progress can be measured honestly from a real baseline.</p>`;

  const foundingNote = draft.founding
    ? `<p class="note">Founding client rate: ${formatProposalPrice(price)} for the first ${FOUNDING_SLOTS} Discovery Sprint clients (standard ${formatProposalPrice(sprint.priceCents)}). When the sprint is complete, I will ask for your honest feedback. If you are comfortable with it, I would also welcome permission to share a short case study and testimonial. That part is optional, and the founding rate does not depend on it.</p>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Proposal: ${e(draft.projectName)} - Serrano Signal</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header>
<div class="studio">Serrano Signal</div>
<div class="tagline">UI/UX, Product &amp; Digital Marketing</div>
</header>
<h1>Proposal: ${e(draft.projectName)}</h1>
<dl class="meta">
<div><dt>Prepared for</dt><dd>${e(preparedFor)}</dd></div>
<div><dt>Prepared by</dt><dd>Marco Serrano (Orlando, FL)</dd></div>
<div><dt>Date</dt><dd><time datetime="${e(draft.date)}">${formatDay(draft.date)}</time></dd></div>
<div><dt>Valid until</dt><dd><time datetime="${validUntil}">${formatDay(validUntil)}</time></dd></div>
</dl>

<h2>1. Summary</h2>
<p>${e(draft.clientName)} has ${e(draft.coreProblem)}. When a workflow, product, or landing page makes people pause and guess, they leave instead of signing up or buying.</p>
<p>This proposal outlines a focused, fixed-scope sprint: the ${e(sprint.name)}. Success looks like ${e(draft.successOutcome)}.</p>
<h3>How I work (human-led, AI-assisted)</h3>
<p>I lead every product, UI/UX, operational, and marketing decision directly so nothing gets lost between handoffs. I pair firsthand user-friction observation with modern tools (Figma, Framer, GA4, Power BI, Python) and AI-assisted prototyping (Claude, Gemini, Cursor, Grok) to keep the process lean and direct. I take on one active sprint at a time so your project gets focused execution and direct communication.</p>

<h2>2. Goals &amp; measurement</h2>
<h3>The problem</h3>
${paragraphs(draft.problemDetail)}
<h3>What you will have at the end</h3>
<ul>
<li>${e(draft.primaryOutcome)}</li>
<li>${e(draft.operationalOutcome)}</li>
<li>${e(draft.measurementOutcome)}</li>
</ul>
${metrics}
<p class="note">Note on guarantees: I do not promise specific spikes in traffic or revenue. I promise an honest diagnosis, a clear baseline, and focused work designed to remove the friction costing you conversions.</p>

<h2>3. Sprint options &amp; scope</h2>
<p>Every engagement at Serrano Signal runs strictly as one of three fixed-price, fixed-scope sprints. There is no hourly billing, no bloated menu, and no surprise add-ons.</p>
<p><strong>Recommended starting point for new clients:</strong> if we have not worked together yet, start with the Discovery Sprint (${formatProposalPrice(SPRINTS.discovery.foundingPriceCents!)} founding rate for the first ${FOUNDING_SLOTS} clients). It gives you a fast, low-risk diagnosis, lets you test how I think and communicate before committing to a larger sprint, and includes a ${formatProposalPrice(UPGRADE_CREDIT_CENTS)} credit if you move into a Design Sprint within ${UPGRADE_CREDIT_DAYS} days.</p>
<table>
<thead><tr><th>Sprint</th><th>Investment</th><th>Typical timeline</th><th>Best for</th></tr></thead>
<tbody>
${comparison}
</tbody>
</table>
<p class="note">Typical timelines: Discovery Sprint ${SPRINTS.discovery.timeline}, Design Sprint ${SPRINTS.design.timeline}, Launch Sprint ${SPRINTS.launch.timeline}. Exact start and delivery dates are confirmed in writing after the kickoff call, based on the agreed scope and the open sprint slot.</p>

<section data-sprint-detail="${sprint.id}">
<h3>Selected sprint: ${e(sprint.name)} (${formatProposalPrice(price)}${draft.founding ? ' founding rate' : ''} | typically ${e(sprint.timeline)})</h3>
<p>${e(sprint.summary)}</p>
<p><strong>Included:</strong></p>
<ul>
${sprint.included.map((item) => `<li>${e(item)}</li>`).join('\n')}
</ul>
<p><strong>Not included:</strong> ${e(sprint.notIncluded)}</p>
<p><strong>Deliverables:</strong> ${sprint.deliverables.map(e).join('; ')}.</p>
<p><strong>Format:</strong> ${e(sprint.format)}.</p>
</section>
${foundingNote}
<h3>What I do not do</h3>
<p>To keep quality high and scopes tight, these areas are handled by dedicated specialists:</p>
<ul>
${NOT_DO.map((item) => `<li>${e(item)}</li>`).join('\n')}
</ul>

<h2>4. Timeline &amp; how we work</h2>
<p>The ${e(sprint.name)} typically runs ${e(sprint.timeline)}. Exact start and delivery dates are confirmed in writing after the kickoff call, based on the agreed scope and the open sprint slot. Consolidated feedback within 48 hours of each milestone keeps the work moving. If feedback takes longer, the timeline shifts by the same amount. If feedback is delayed by more than 7 calendar days, the sprint pauses and resumes in the next open slot.</p>
<ul>
<li><strong>Kickoff:</strong> a focused 30-minute kickoff call. You share read/editor access, existing brand assets, and customer context.</li>
<li><strong>Async execution:</strong> I work asynchronously in deep focus blocks and send clear written progress updates and short Loom walkthroughs at each milestone.</li>
<li><strong>Clear feedback:</strong> one designated decision-maker on your side leaves consolidated feedback directly in Figma or Notion within 48 hours. Every sprint includes one consolidated revision round: one grouped set of feedback, and I make those changes.</li>
<li><strong>Handoff:</strong> a 30-minute readout or handoff call, and every file transfers cleanly to your team.</li>
</ul>
<p><strong>Live calls:</strong> ${CALL_WINDOWS}, through my scheduling link. In your timezone (${e(draft.timezone??'America/New_York')}), 8:00 PM ET on ${e(formatDay(draft.date))} is ${e(convertWallTime(draft.date,20,0,'America/New_York',draft.timezone??'America/New_York',draft.language??'en'))}. ${ASYNC_WINDOWS} (Tuesday through Saturday).</p>${draft.asyncNote?`<p><strong>Async handoff:</strong> ${e(draft.asyncNote)}</p>`:''}
<p><strong>Tools &amp; security:</strong> all accounts stay in your name, and I default to clean free or low-cost modern tools whenever possible so you avoid unnecessary software lock-in. I request only minimum required access and never share passwords over email or chat.</p>

<h2>5. Investment &amp; payment</h2>
<p class="total">Selected sprint total: ${formatProposalPrice(price,currencyOr(draft.currency))} ${currencyOr(draft.currency)}</p>
<p>${e(sprint.name)}: 50% (${formatProposalPrice(split.upfrontCents,currencyOr(draft.currency))}) upfront to reserve your sprint slot, 50% (${formatProposalPrice(split.deliveryCents,currencyOr(draft.currency))}) on delivery. Every sprint is paid 50% upfront and 50% on delivery, and invoices are sent and paid through Stripe Invoicing. Invoices are due within 7 days.</p>
<p><strong>Upgrade credit:</strong> if you book a Design Sprint (${formatProposalPrice(SPRINTS.design.priceCents)}) within ${UPGRADE_CREDIT_DAYS} days of completing a Discovery Sprint, a ${formatProposalPrice(UPGRADE_CREDIT_CENTS)} credit is applied directly toward your Design Sprint total. The credit applies to the Design Sprint only.</p>
<p><strong>Fixed scope:</strong> prices are fixed per sprint so there is zero hourly guesswork. Any out-of-scope additions or extra revision rounds are quoted clearly in writing before work begins. Third-party services (hosting, domains, analytics tools, licensed fonts, stock assets) are paid directly by you.</p>

<h2>6. Terms</h2>
<ul>
<li><strong>This proposal:</strong> it is good for ${PROPOSAL_VALID_DAYS} days, until ${formatDay(validUntil)}. It is not a contract by itself. If you want to go ahead, we both sign a short written agreement before any work starts.</li>
<li><strong>Payment &amp; start:</strong> you pay 50% to book your sprint and 50% on delivery, through Stripe invoices. Day 1 starts once the agreement is signed, the first payment clears, and I have the access I need.</li>
<li><strong>Assumptions:</strong> you provide your existing brand assets and customer context at kickoff, share the read/editor access the work needs, and one designated decision-maker gives consolidated feedback within 48 hours of each milestone.</li>
<li><strong>Ownership:</strong> once the final payment is made, everything I create specifically for your project is yours. I keep the general templates, methods, and know-how I bring to every project.</li>
<li><strong>Portfolio:</strong> I only show your project in my portfolio or a case study if you give me permission in writing first. Saying no is completely fine.</li>
<li><strong>Revisions:</strong> every sprint includes one consolidated revision round. Extra rounds, or changes after you approve a milestone, are quoted in writing before I start them.</li>
<li><strong>Support:</strong> if you spot a broken link, prototype interaction issue, or tracking error in what I delivered within 14 days of handoff, tell me and I will fix it. New work or scope changes are quoted separately.</li>
<li><strong>AI use:</strong> before work starts, you will get a short written note on how I use AI tools and your project information, for your OK. It is attached to the scope.</li>
<li><strong>Ending early:</strong> either of us can end the project early with written notice. You pay for the work done up to that point and keep everything delivered and paid for.</li>
<li><strong>Confidentiality:</strong> your business information stays private. If you would like an NDA, I am happy to sign one.</li>
</ul>

<h2>7. About me &amp; proof of work</h2>
<p>I am Marco Serrano, an independent Orlando-based product builder specializing in UI/UX design, product thinking, and digital marketing. Spending years in customer-facing retail and operational environments trained me to spot friction fast: where people hesitate, build messy workarounds, or walk away. People rarely buy because of a feature list. They buy when the next step is obvious and the risk feels low. I bring that lens to every sprint.</p>
<p><strong>Demo Drive Hub:</strong> a personal side project. I designed and deployed an operations web app to replace a manual whiteboard and group-chat workflow, and piloted it at one automotive retail showroom. During the pilot, 147 demo drives were logged over roughly six weeks, with zero double-bookings. Booking time dropped from an estimated 3 to 5 minutes to an estimated 30 to 60 seconds per booking, and the data showed that real drives averaged 57 minutes instead of the assumed 30. Advisors stopped losing notes and double-booking vehicles, and leadership gained accurate drive-duration data for daily staffing.</p>
<p><strong>Independence note:</strong> Serrano Signal operates strictly independently. All portfolio work and all client engagements are conducted independently and are not affiliated with, sponsored by, or endorsed by any current or former employer.</p>
<p class="note">Currently completing a B.S. in Digital Marketing at Full Sail University (expected June 2027).</p>

<h2>8. Next steps &amp; contact</h2>
<ul>
<li><strong>Review:</strong> review this proposal with your team and reply with any questions.</li>
<li><strong>Confirm:</strong> confirm your selected sprint. I will send the short agreement, kickoff invoice, and onboarding checklist.</li>
<li><strong>Start:</strong> book our 30-minute kickoff call at <a href="${BOOKING_URL}">calendly.com/mhmjay15/30min</a> (live calls ${CALL_WINDOWS}) and start Day 1 of your sprint.</li>
</ul>
<p>Marco Serrano, Serrano Signal (Orlando, FL)<br>
Email: <a href="mailto:${STUDIO_EMAIL}">${STUDIO_EMAIL}</a><br>
Booking: <a href="${BOOKING_URL}">calendly.com/mhmjay15/30min</a><br>
Portfolio: <a href="https://marco-serrano.netlify.app">marco-serrano.netlify.app</a></p>

<footer>Serrano Signal - Proposal for ${e(preparedFor)}, valid until ${formatDay(validUntil)}.</footer>
</main>
</body>
</html>
`;
  const leftover = html.match(PLACEHOLDER);
  if (leftover) throw new Error(`proposal still contains a bracket placeholder: ${leftover[0]}`);
  return html;
}
