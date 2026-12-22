// 3.1 preview: Serrano Signal jobs. Pure model shared by the page, the Worker and
// the tests (scripts/test-job.mjs). A job is one sold sprint for one client: seeded
// tasks from the v5.4 scope, a deliverable vault, 50/50 invoices and a handoff doc.
// Human in the loop throughout: anything an agent submits lands as Draft, and only
// Marco approves or sends. Nothing here sends anything.
//
// Rules that live here and nowhere else:
// - Money is integer cents; splitCents is 50/50 with the odd cent on the final half.
// - Seed tasks are the exact v5.4 sprint scope, nothing invented beyond kickoff/readout.
// - A deliverable only counts toward the handoff when Approved or Delivered; a Draft
//   from an agent never satisfies a requirement by itself.
// - renderHandoffHtml escapes every piece of user text, links only https URLs, carries
//   no passwords, and throws if a bracket placeholder survives into the output.
import {
  SPRINT_IDS, STUDIO_EMAIL, addDays, escapeHtml, etToday, formatDay,
  formatProposalPrice, validDay, type Result, type SprintId,
} from './proposal.ts';
import type { Agreement } from './agreement.ts';
import { cleanIntl, type Currency } from './intl.ts';

export type { Result, SprintId, Agreement };
/** 3.1/3.4.5: job workflows: the three v5.4 sprints plus Marketing Strategy (internal/unconfirmed Digital Marketing Strategist workflow template; requires a Marco-entered price, not a v5.4 proposal sprint). */
export const JOB_SPRINTS = [...SPRINT_IDS, 'marketing'] as const;
export type JobSprint = (typeof JOB_SPRINTS)[number];
export const JOB_SPRINT_NAMES: Record<JobSprint,string> = { discovery:'Discovery Sprint', design:'Design Sprint', launch:'Launch Sprint', marketing:'Marketing Strategy (internal, unconfirmed)' };
export const isJobSprint=(v:unknown):v is JobSprint=>typeof v==='string'&&(JOB_SPRINTS as readonly string[]).includes(v);
const err = (error: string): Result<never> => ({ ok: false, error });

export const JOB_STATUSES = ['Active', 'Blocked', 'QA', 'Delivered', 'Closed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const TASK_STATUSES = ['todo', 'doing', 'blocked', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const OWNERS = ['Marco', 'Agent'] as const;
export type Owner = (typeof OWNERS)[number];
export const DELIVERABLE_TYPES = [
  'Brand kit', 'Logo', 'Fonts', 'Colors', 'Guidelines',
  'Screenshots', 'Figma', 'Documentation', 'Export', 'Strategy doc', 'Audience research', 'Content calendar', 'Campaign plan', 'Analytics report', 'Other',
] as const;
export type DeliverableType = (typeof DELIVERABLE_TYPES)[number];
export const DELIVERABLE_STATUSES = ['Draft', 'Approved', 'Delivered'] as const;
export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];
export const HANDOFF_STATUSES = ['Draft', 'Approved', 'Sent'] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];
export type InvoiceKind = 'deposit' | 'final';

export interface Ga4Event { name: string; done: boolean }
export interface JobGa4 { measurementId: string | null; connected: boolean; events: Ga4Event[] }
/** GA4 habit defaults: booking and contact conversions first (Marco Dec 20, 2026). */
export const defaultGa4Events = (): Ga4Event[] => [
  { name: 'book_appointment', done: false }, { name: 'contact_submit', done: false }, { name: 'generate_lead', done: false },
];
export interface Job {
  phase: string;
  ga4: JobGa4;
  id: number;
  client: string;
  prospectKey: string | null;
  proposalId: number | null;
  sprint: JobSprint;
  priceCents: number;
  status: JobStatus;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  dueDate: string;
  test?: boolean;
  createdAt: number;
  updatedAt: number;
  country?: string|null; timezone?: string; currency?: Currency; language?: string; phoneCode?: string|null; addressCountry?: string|null; asyncNote?: string|null;
}

export interface JobTask {
  id: number;
  jobId: number;
  title: string;
  owner: Owner;
  status: TaskStatus;
  /** YYYY-MM-DD or null */
  due: string | null;
  note: string | null;
  sort: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface Deliverable {
  id: number;
  jobId: number;
  type: DeliverableType;
  title: string;
  url: string | null;
  content: string | null;
  version: number;
  addedBy: Owner;
  status: DeliverableStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Handoff {
  id: number;
  jobId: number;
  status: HandoffStatus;
  summary: string;
  nextSteps: string;
  /** Required deliverable types still missing when this handoff was created. */
  missing: DeliverableType[];
  /** Marco created it despite missing deliverables. */
  override: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ClientEvent {
  id: number;
  jobId: number | null;
  prospectKey: string | null;
  kind: string;
  label: string;
  actor: string;
  at: number;
}

export interface JobInvoiceRef {
  id: number;
  number: string;
  kind: InvoiceKind | null;
  status: string;
  amountCents: number;
  deletedAt?: number | null;
}

export interface JobFull {
  job: Job;
  tasks: JobTask[];
  deliverables: Deliverable[];
  handoffs: Handoff[];
  events: ClientEvent[];
  invoices: JobInvoiceRef[];
  /** The proposal's agreement (newest, void included), or null: manual jobs and
   *  proposal jobs with no agreement recorded yet both read null. */
  agreement: Agreement | null;
}

/** A draft invoice waiting on Marco (the approvals queue). Never auto-sent. */
export interface ApprovalInvoice {
  id: number;
  number: string;
  client: string;
  amountCents: number;
  status: string;
  test?: boolean;
  /** 3.2: for inbox age badges and money+age sorting */
  createdAt: number;
  dueDate: string;
}

/** Typical sprint length in calendar days (the long end of the v5.4 timeline). */
export const SPRINT_DAYS: Record<JobSprint, number> = { discovery: 10, design: 21, launch: 14, marketing: 21 };
export const sprintDueDate = (sprint: JobSprint, startDate: string): string =>
  addDays(startDate, SPRINT_DAYS[sprint]);

/** Current phase inside a job, tailored per workflow. Status stays separate. */
export const JOB_PHASES: Record<JobSprint, readonly string[]> = {
  discovery: ['Kickoff', 'Research', 'Findings', 'Recommendations', 'Readout'],
  design: ['Kickoff', 'UX flow', 'Design', 'Prototype', 'QA and handoff'],
  launch: ['Kickoff', 'Positioning', 'Copy', 'Content', 'GA4 setup', 'Production build', 'Domain and source handoff', 'Publish'],
  marketing: ['Kickoff', 'Research', 'Strategy', 'Content and SEO', 'Campaign', 'Measurement', 'Optimization'],
};
export const phasesFor = (s: JobSprint): string[] => [...JOB_PHASES[s]];
export const defaultPhase = (s: JobSprint): string => JOB_PHASES[s][0];
export const finalPhase = (s: JobSprint): string => JOB_PHASES[s][JOB_PHASES[s].length - 1];
export const isJobPhase = (s: JobSprint, v: unknown): v is string =>
  typeof v === 'string' && JOB_PHASES[s].includes(v);

export interface TimelineExpectation {
  rangeLabel: string; minDays: number; maxDays: number; estimate: boolean;
  clientGets: string[]; marcoApproves: string[]; agentDoes: string[];
  deliverables: { type: DeliverableType; dueOffsetDays: number }[];
}
/** Realistic expectations. v5.4 ranges exact; Marketing Strategy is an internal/unconfirmed workflow template, 14 to 21 days. */
export const TIMELINE_EXPECTATIONS: Record<JobSprint, TimelineExpectation> = {
  discovery: { rangeLabel: '7 to 10 calendar days', minDays: 7, maxDays: 10, estimate: false,
    clientGets: ['Teardown findings', 'Marketing audit with 3 ranked growth moves', 'Agent-readiness audit (public sources only)', 'Clickable working preview of the key fix', 'Prioritized fix list', 'Roadmap and readout with Marco'],
    marcoApproves: ['Findings, growth moves, and preview', 'Readout before it goes to the client'],
    agentDoes: ['Research, teardown, and local SEO check', 'Funnel leak map and visible-data snapshot (unknowns labeled)', 'Draft findings with screenshots and working preview'],
    deliverables: [{ type: 'Screenshots', dueOffsetDays: 5 }, { type: 'Documentation', dueOffsetDays: 8 }] },
  design: { rangeLabel: '14 to 21 calendar days', minDays: 14, maxDays: 21, estimate: false,
    clientGets: ['UX flow and wireframes', 'Hi-fi screens or landing page', 'Prototype and dev handoff', 'Agent profile package (client-approved facts)', 'GA4 booking/contact event spec with recorded baseline'],
    marcoApproves: ['Design direction', 'Prototype, GA4 events, and handoff'],
    agentDoes: ['Flow mapping and wireframes', 'Prototype build and QA checks', 'Record analytics baseline and monthly data snapshot'],
    deliverables: [{ type: 'Figma', dueOffsetDays: 16 }, { type: 'Screenshots', dueOffsetDays: 19 }, { type: 'Documentation', dueOffsetDays: 21 }] },
  launch: { rangeLabel: '14 calendar days', minDays: 14, maxDays: 14, estimate: false,
    clientGets: ['Positioning and landing copy', '10 launch posts with schedule', 'GA4 booking/contact conversion events verified', 'Production site live on client-owned hosting with custom domain', 'Source repository / project files on final payment', 'Recorded baseline and monthly data snapshot'],
    marcoApproves: ['Copy and posts', 'Production scope guardrail (one landing page up to 8 sections or agreed small marketing site)', 'GA4 events, baseline, domain DNS, source handoff, and publish checklist', 'Kickoff, walkthrough, and close calls with client'],
    agentDoes: ['Content calendar', 'Draft posts ready to publish', 'Production build and deployment prep (internal; client-facing walkthrough is recorded screen walkthrough checked for smooth playback)', 'Record analytics baseline and monthly data snapshot'],
    deliverables: [{ type: 'Documentation', dueOffsetDays: 6 }, { type: 'Content calendar', dueOffsetDays: 9 }] },
  marketing: { rangeLabel: '14 to 21 calendar days', minDays: 14, maxDays: 21, estimate: false,
    clientGets: ['Audience/competitor research', 'Channel/content/campaign strategy', 'GA4 + KPI reporting plan'],
    marcoApproves: ['Strategy and campaign plan', 'Measurement plan before launch'],
    agentDoes: ['Audience/competitor/SEO research', 'Calendar + KPI dashboard draft'],
    deliverables: [{ type: 'Audience research', dueOffsetDays: 6 }, { type: 'Strategy doc', dueOffsetDays: 8 }, { type: 'Content calendar', dueOffsetDays: 11 }, { type: 'Campaign plan', dueOffsetDays: 15 }, { type: 'Analytics report', dueOffsetDays: 19 }] },
};
export const timelineExpectation = (s: JobSprint): TimelineExpectation => TIMELINE_EXPECTATIONS[s];
export const isOverdueDay = (due: string | null, today: string): boolean => !!due && due < today;

/** GA4 settings: measurement ID only, never secrets, never live data. */
export interface Ga4Input { measurementId: string | null; connected: boolean; events: Ga4Event[] }
export function parseGa4Input(raw: unknown): Result<Ga4Input> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['measurementId', 'connected', 'events']);
  if (unknown) return err(unknown);
  let measurementId: string | null = null;
  if (raw.measurementId !== undefined && raw.measurementId !== null && raw.measurementId !== '') {
    if (typeof raw.measurementId !== 'string' || !/^G-[A-Z0-9]{4,20}$/.test(raw.measurementId.trim().toUpperCase())) {
      return err('measurementId must look like G-XXXXXXXXXX');
    }
    measurementId = raw.measurementId.trim().toUpperCase();
  }
  const connected = raw.connected === undefined ? false : raw.connected;
  if (typeof connected !== 'boolean') return err('connected must be true or false');
  if (connected && !measurementId) return err('add the GA4 measurement ID before marking connected');
  const rawEvents = raw.events === undefined ? defaultGa4Events() : raw.events;
  if (!Array.isArray(rawEvents) || rawEvents.length !== 3) return err('events must list exactly 3 GA4 events');
  const events: Ga4Event[] = [];
  for (const e of rawEvents) {
    if (!isObj(e) || typeof e.name !== 'string' || typeof e.done !== 'boolean') return err('each GA4 event needs a name and done true or false');
    const name = cleanLine(e.name);
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) return err('GA4 event names use lowercase letters, numbers and underscores');
    events.push({ name, done: e.done });
  }
  if (new Set(events.map((e) => e.name)).size !== 3) return err('GA4 event names must be different');
  return { ok: true, value: { measurementId, connected, events } };
}

/** The follow-up task a Delivered job spawns, due 7 days after delivery. */
export const FOLLOWUP_TASK_TITLE = 'Review / follow-up with client';
export const FOLLOWUP_DAYS = 7;

/** Open tasks that block marking Delivered/Closed (excludes the post-delivery follow-up when marking Delivered). */
export const openTasksForCompletion = (tasks: readonly JobTask[], target: 'Delivered' | 'Closed'): JobTask[] =>
  tasks.filter((t) => t.status !== 'done' && !(target === 'Delivered' && t.title === FOLLOWUP_TASK_TITLE));

// ---------- seed tasks: the exact v5.4 scope ----------

export interface SeedTask { title: string; owner: Owner; dueOffsetDays: number }

const SEEDS: Record<JobSprint, readonly SeedTask[]> = {
  discovery: [
    { title: 'Kickoff call: goals, audience, current blockers', owner: 'Marco', dueOffsetDays: 0 },
    { title: 'Research: product, workflow, or landing page teardown', owner: 'Agent', dueOffsetDays: 3 },
    { title: 'Audit findings: high-friction steps and where users hesitate', owner: 'Agent', dueOffsetDays: 5 },
    { title: 'Marketing audit: local SEO check (Google profile, reviews, service-area presence)', owner: 'Agent', dueOffsetDays: 5 },
    { title: 'Marketing audit: funnel leak map and data snapshot where visible (unknowns labeled)', owner: 'Agent', dueOffsetDays: 6 },
    { title: 'Marketing audit: 3 ranked growth moves', owner: 'Marco', dueOffsetDays: 7 },
    { title: 'Recommendations: prioritized fix list (Now / Next / Later)', owner: 'Marco', dueOffsetDays: 7 },
    { title: 'Roadmap: v1 redesign or implementation plan', owner: 'Marco', dueOffsetDays: 8 },
    { title: 'Agent-readiness audit: public sources only, gaps ranked, unknowns labeled', owner: 'Agent', dueOffsetDays: 8 },
    { title: 'Working preview: clickable preview of the key fix (sample data labeled, not a finished rebuild)', owner: 'Agent', dueOffsetDays: 8 },
    { title: 'Recorded screen walkthrough: check smooth playback before sending', owner: 'Agent', dueOffsetDays: 9 },
    { title: 'Revision round: one consolidated set of feedback on findings', owner: 'Marco', dueOffsetDays: 9 },
    { title: 'Readout / close call with Marco: walk through findings and next steps', owner: 'Marco', dueOffsetDays: 10 },
  ],
  design: [
    { title: 'Kickoff call: scope the core flow or landing page', owner: 'Marco', dueOffsetDays: 0 },
    { title: 'Brand review: confirm existing brand assets and direction', owner: 'Marco', dueOffsetDays: 2 },
    { title: 'UX flow mapping and wireframes', owner: 'Agent', dueOffsetDays: 6 },
    { title: 'Hi-fi screens or landing page design in Figma', owner: 'Marco', dueOffsetDays: 12 },
    { title: 'Interactive clickable prototype', owner: 'Agent', dueOffsetDays: 16 },
    { title: 'Copy direction and microcopy: headlines, buttons, forms, friction points', owner: 'Marco', dueOffsetDays: 17 },
    { title: 'QA: prototype interactions, copy, and handoff notes', owner: 'Marco', dueOffsetDays: 19 },
    { title: 'Agent profile package: client-approved facts only, human-readable and machine-readable, no credentials', owner: 'Agent', dueOffsetDays: 19 },
    { title: 'GA4 habit: booking/contact conversion events specified, baseline recorded, monthly data snapshot in client record', owner: 'Marco', dueOffsetDays: 20 },
    { title: 'Revision round and developer handoff', owner: 'Marco', dueOffsetDays: 21 },
  ],
  launch: [
    { title: 'Kickoff call: positioning inputs and access', owner: 'Marco', dueOffsetDays: 0 },
    { title: 'Positioning brief: 10-second value proposition', owner: 'Marco', dueOffsetDays: 3 },
    { title: 'Landing page copy document: conversion-focused, wireframe-ready', owner: 'Marco', dueOffsetDays: 6 },
    { title: 'Content calendar and posting schedule', owner: 'Agent', dueOffsetDays: 7 },
    { title: '10 launch posts (5 LinkedIn, 5 X) ready to publish', owner: 'Agent', dueOffsetDays: 9 },
    { title: 'GA4 setup: 3 core conversion events configured and verified, including booking/contact conversion events', owner: 'Marco', dueOffsetDays: 11 },
    { title: 'Production build: one landing page up to 8 sections or agreed small marketing site (ecommerce/member/custom booking/backend/complex migration quoted separately)', owner: 'Agent', dueOffsetDays: 11 },
    { title: 'Agent wiring: publish approved profile and boundaries where platform allows, kill switch documented, no autonomous booking/payment', owner: 'Agent', dueOffsetDays: 12 },
    { title: 'Revision round: one consolidated set of feedback on copy and posts', owner: 'Marco', dueOffsetDays: 12 },
    { title: 'Deploy live to client-owned hosting (Cloudflare Pages/Framer), zero hosting markup', owner: 'Marco', dueOffsetDays: 13 },
    { title: 'Custom domain DNS via delegate access: web records only (A/CNAME), MX/TXT untouched, never shared passwords', owner: 'Marco', dueOffsetDays: 13 },
    { title: 'GA4 habit: baseline recorded, monthly data snapshot in client record', owner: 'Agent', dueOffsetDays: 13 },
    { title: 'Source handoff on final payment: repo/project files, secrets removed, env vars in client account, handoff doc', owner: 'Marco', dueOffsetDays: 14 },
    { title: 'Care choice recorded: $99/month Care Plan via Stripe Subscription (cancel with 7 days notice) or self-managed $0/month ($75/small change)', owner: 'Marco', dueOffsetDays: 14 },
    { title: 'Walkthrough / close call with Marco and publish checklist: final checks before launch', owner: 'Marco', dueOffsetDays: 14 },
  ],
  // Digital Marketing Strategist workflow: standard practice + Marco's Full Sail
  // coursework areas (folder listing seen Dec 17, 2026: analytics/reporting, online
  // campaign development, citations/local SEO, A/B testing, analytics optimization).
  marketing: [
    { title: 'Kickoff: goals, offer, access, and constraints', owner: 'Marco', dueOffsetDays: 0 },
    { title: 'Audience and persona research', owner: 'Agent', dueOffsetDays: 4 },
    { title: 'Competitor audit: positioning, channels, content', owner: 'Agent', dueOffsetDays: 6 },
    { title: 'Channel strategy: where to show up and why', owner: 'Marco', dueOffsetDays: 8 },
    { title: 'Content pillars and calendar', owner: 'Agent', dueOffsetDays: 11 },
    { title: 'SEO basics: keywords, on-page, citations and local SEO', owner: 'Agent', dueOffsetDays: 13 },
    { title: 'Paid and social campaign plan', owner: 'Marco', dueOffsetDays: 15 },
    { title: 'GA4 measurement plan: events, conversions, UTMs', owner: 'Marco', dueOffsetDays: 17 },
    { title: 'KPI dashboard and reporting cadence', owner: 'Agent', dueOffsetDays: 19 },
    { title: 'Optimization sprint: A/B tests and next experiments', owner: 'Marco', dueOffsetDays: 21 },
  ],
};

/** The seeded task list for a sprint starting on startDate (YYYY-MM-DD). */
export function seedTasks(sprint: JobSprint, startDate: string): SeedTask[] {
  if (!isJobSprint(sprint)) throw new Error(`unknown sprint: ${sprint}`);
  if (!validDay(startDate)) throw new Error(`startDate must be a real day, YYYY-MM-DD: ${startDate}`);
  return SEEDS[sprint].map((t) => ({ ...t }));
}

// ---------- progress and money ----------

export interface JobProgress {
  done: number;
  total: number;
  percent: number;
  next: JobTask | null;
  blocked: JobTask[];
}

/** Done/total/percent, the next open task (sort order, then due), and the blocked ones. */
export function jobProgress(tasks: readonly JobTask[]): JobProgress {
  const ordered = [...tasks].sort((a, b) =>
    a.sort - b.sort
    || (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31')
    || a.id - b.id);
  const done = ordered.filter((t) => t.status === 'done').length;
  const total = ordered.length;
  return {
    done,
    total,
    percent: total ? (done === total ? 100 : Math.min(99, Math.round((done / total) * 100))) : 0,
    next: ordered.find((t) => t.status !== 'done') ?? null,
    blocked: ordered.filter((t) => t.status === 'blocked'),
  };
}

/** 50/50, odd cent on the final half: splitCents(60001) -> { deposit: 30000, final: 30001 }. */
export function splitCents(priceCents: number): { deposit: number; final: number } {
  if (!Number.isInteger(priceCents) || priceCents < 0) throw new Error(`priceCents must be a non-negative whole number of cents: ${priceCents}`);
  const deposit = Math.floor(priceCents / 2);
  return { deposit, final: priceCents - deposit };
}

// ---------- required deliverables ----------

const REQUIRED: Record<JobSprint, readonly DeliverableType[]> = {
  discovery: ['Documentation', 'Screenshots'],
  design: ['Figma', 'Screenshots', 'Documentation'],
  launch: ['Documentation', 'Content calendar'],
  marketing: ['Strategy doc', 'Audience research', 'Content calendar', 'Campaign plan', 'Analytics report'],
};

/** The deliverable types a sprint must hand over. Brand kit items stay optional:
 *  v5.4 works from the client's existing brand, it does not sell a logo package. */
export function requiredDeliverables(sprint: JobSprint): DeliverableType[] {
  if (!isJobSprint(sprint)) throw new Error(`unknown sprint: ${sprint}`);
  return [...REQUIRED[sprint]];
}

/** Required types with no Approved or Delivered deliverable yet. Drafts never count. */
export function missingDeliverables(
  sprint: JobSprint,
  deliverables: readonly Pick<Deliverable, 'type' | 'status'>[],
): DeliverableType[] {
  const have = new Set(
    deliverables.filter((d) => d.status === 'Approved' || d.status === 'Delivered').map((d) => d.type),
  );
  return requiredDeliverables(sprint).filter((t) => !have.has(t));
}

// ---------- transitions ----------

export const JOB_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  Active: ['Blocked', 'QA', 'Delivered', 'Closed'],
  Blocked: ['Active', 'QA', 'Closed'],
  QA: ['Active', 'Blocked', 'Delivered', 'Closed'],
  Delivered: ['Closed', 'Active'],
  Closed: ['Active'],
};
export const canTransitionJob = (from: JobStatus, to: JobStatus): boolean =>
  (JOB_TRANSITIONS[from] ?? []).includes(to);

/** Draft -> Approved -> Sent; an approved handoff can go back to Draft for edits. Sent is final. */
export const HANDOFF_TRANSITIONS: Record<HandoffStatus, readonly HandoffStatus[]> = {
  Draft: ['Approved'],
  Approved: ['Sent', 'Draft'],
  Sent: [],
};
export const canTransitionHandoff = (from: HandoffStatus, to: HandoffStatus): boolean =>
  (HANDOFF_TRANSITIONS[from] ?? []).includes(to);

/** Draft -> Approved -> Delivered; Approved -> Draft is "request changes". Delivered is final. */
export const DELIVERABLE_TRANSITIONS: Record<DeliverableStatus, readonly DeliverableStatus[]> = {
  Draft: ['Approved'],
  Approved: ['Delivered', 'Draft'],
  Delivered: [],
};
export const canTransitionDeliverable = (from: DeliverableStatus, to: DeliverableStatus): boolean =>
  (DELIVERABLE_TRANSITIONS[from] ?? []).includes(to);

// ---------- input validation ----------

const PROSPECT_KEY = /^prospect:[a-z0-9][a-z0-9-]{0,79}$/;
/** A bracket placeholder like [CLIENT NAME] or [TODO]. Ordinary bracketed text is fine. */
const PLACEHOLDER = /\[(?:[A-Z][A-Z0-9 _/-]{1,60}|TODO|TBD|PLACEHOLDER|INSERT[^\]\n]*)\]/;
const LIMITS = {
  client: 120, title: 160, note: 1000, content: 10000, summary: 2000, nextSteps: 2000, url: 2000,
} as const;
const BLOCK_FIELDS = new Set(['note', 'content', 'summary', 'nextSteps']);
export const MAX_PRICE_CENTS = 100_000_000;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function noUnknown(r: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const k of Object.keys(r)) if (!allowed.includes(k)) return `unknown field: ${k}`;
  return null;
}

function cleanLine(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanBlock(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function textField(
  r: Record<string, unknown>, field: keyof typeof LIMITS, required: boolean,
): Result<string | null> {
  const raw = r[field];
  if (raw === undefined || raw === null || raw === '') {
    return required ? err(`${field} is required`) : { ok: true, value: null };
  }
  if (typeof raw !== 'string') return err(`${field} must be text`);
  const max = LIMITS[field];
  if (raw.length > max * 2 + 100) return err(`${field} must be at most ${max} characters`);
  const value = BLOCK_FIELDS.has(field) ? cleanBlock(raw) : cleanLine(raw);
  if (!value) return required ? err(`${field} is required`) : { ok: true, value: null };
  if (value.length > max) return err(`${field} must be at most ${max} characters`);
  if (field !== 'content' && PLACEHOLDER.test(value)) {
    return err(`${field} still contains a bracket placeholder; write the real text`);
  }
  return { ok: true, value };
}

function dayField(r: Record<string, unknown>, field: string): Result<string | null> {
  const raw = r[field];
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  if (!validDay(raw)) return err(`${field} must be a real day, YYYY-MM-DD`);
  return { ok: true, value: raw };
}

function intField(
  r: Record<string, unknown>, field: string, min: number, max: number,
): Result<number | null> {
  const raw = r[field];
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    return err(`${field} must be a whole number from ${min} to ${max}`);
  }
  return { ok: true, value: raw };
}

export interface JobInput {
  /** Null only when proposalId names the client; the store fills it from the proposal. */
  client: string | null;
  prospectKey: string | null;
  proposalId: number | null;
  /** Null only when proposalId names the sprint; the store fills it from the proposal. */
  sprint: JobSprint | null;
  /** Null means the sprint price (or the proposal price, or founding when set). */
  priceCents: number | null;
  /** The $400 founding Discovery rate, manual jobs only. Ignored with a proposal. */
  founding: boolean;
  /** Marco starts a proposal job without an accepted agreement anyway. The store
   *  refuses without it (agreementRequired) and logs the override when used. */
  agreementOverride: boolean;
  startDate: string;
  /** Null means startDate plus the sprint's typical length; the store fills it. */
  dueDate: string | null;
  test: boolean;
  country:string|null; timezone:string; currency:Currency; language:string; phoneCode:string|null; addressCountry:string|null; asyncNote:string|null;
}

export function parseJobProspectLink(raw: unknown): Result<{ prospectKey: string }> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['prospectKey']);
  if (unknown) return err(unknown);
  if (typeof raw.prospectKey !== 'string' || !PROSPECT_KEY.test(raw.prospectKey)) {
    return err('prospectKey must look like prospect:<id>');
  }
  return { ok: true, value: { prospectKey: raw.prospectKey } };
}

/**
 * Validate a job create body. Manual create needs client + sprint; a proposal create
 * needs proposalId (approved or sent, checked by the store) and may leave client,
 * sprint and price to the proposal. Start defaults to today ET.
 */
export function parseJobInput(raw: unknown, now: number = Date.now()): Result<JobInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['client', 'prospectKey', 'proposalId', 'sprint', 'priceCents', 'founding', 'agreementOverride', 'startDate', 'dueDate', 'test','country','timezone','currency','language','phoneCode','addressCountry','asyncNote']);
  if (unknown) return err(unknown);
  const client = textField(raw, 'client', false);
  if (!client.ok) return client;
  const proposalId = intField(raw, 'proposalId', 1, Number.MAX_SAFE_INTEGER);
  if (!proposalId.ok) return proposalId;
  let sprint: JobSprint | null = null;
  if (raw.sprint !== undefined && raw.sprint !== null && raw.sprint !== '') {
    if (!isJobSprint(raw.sprint)) {
      return err(`sprint must be one of ${JOB_SPRINTS.join(', ')}`);
    }
    sprint = raw.sprint;
  }
  if (!proposalId.value && !client.value) return err('client is required');
  if (!proposalId.value && !sprint) return err(`sprint must be one of ${JOB_SPRINTS.join(', ')}`);
  if (raw.prospectKey !== undefined && raw.prospectKey !== null && raw.prospectKey !== ''
    && (typeof raw.prospectKey !== 'string' || !PROSPECT_KEY.test(raw.prospectKey))) {
    return err('prospectKey must look like prospect:<id>');
  }
  const priceCents = intField(raw, 'priceCents', 1, MAX_PRICE_CENTS);
  if (!priceCents.ok) return priceCents;
  const founding = raw.founding === undefined ? false : raw.founding;
  if (typeof founding !== 'boolean') return err('founding must be true or false');
  if (founding && sprint && sprint !== 'discovery') return err('the founding rate only applies to the Discovery Sprint');
  const agreementOverride = raw.agreementOverride === undefined ? false : raw.agreementOverride;
  if (typeof agreementOverride !== 'boolean') return err('agreementOverride must be true or false');
  const test = raw.test === undefined ? false : raw.test;
  if (typeof test !== 'boolean') return err('test must be true or false');
  if (sprint === 'marketing' && !proposalId.value && priceCents.value === null) {
    return err('Marketing Strategy is internal/unconfirmed and requires a Marco-entered priceCents');
  }
  if (founding && priceCents.value !== null) return err('set either founding or priceCents, not both');
  const start = dayField(raw, 'startDate');
  if (!start.ok) return start;
  const due = dayField(raw, 'dueDate');
  if (!due.ok) return due;
  const startDate = start.value ?? etToday(now);
  if (due.value && due.value < startDate) return err('dueDate cannot be before startDate');
  return {
    ok: true,
    value: {
      client: client.value,
      prospectKey: typeof raw.prospectKey === 'string' && raw.prospectKey ? raw.prospectKey : null,
      proposalId: proposalId.value,
      sprint,
      priceCents: priceCents.value,
      founding,
      agreementOverride,
      startDate,
      dueDate: due.value ?? (sprint ? sprintDueDate(sprint, startDate) : null),
      test, ...cleanIntl(raw),
    },
  };
}

export interface TaskInput {
  title: string;
  owner: Owner;
  status: TaskStatus;
  due: string | null;
  note: string | null;
  /** Null means append at the end; the store fills it. */
  sort: number | null;
}

/** Validate a task create body. Owner defaults to Marco, status to todo. */
export function parseTaskInput(raw: unknown): Result<TaskInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['title', 'owner', 'status', 'due', 'note', 'sort']);
  if (unknown) return err(unknown);
  const title = textField(raw, 'title', true);
  if (!title.ok) return title;
  const note = textField(raw, 'note', false);
  if (!note.ok) return note;
  const owner = raw.owner === undefined || raw.owner === '' ? 'Marco' : raw.owner;
  if (typeof owner !== 'string' || !(OWNERS as readonly string[]).includes(owner)) {
    return err(`owner must be one of ${OWNERS.join(', ')}`);
  }
  const status = raw.status === undefined || raw.status === '' ? 'todo' : raw.status;
  if (typeof status !== 'string' || !(TASK_STATUSES as readonly string[]).includes(status)) {
    return err(`status must be one of ${TASK_STATUSES.join(', ')}`);
  }
  const due = dayField(raw, 'due');
  if (!due.ok) return due;
  const sort = intField(raw, 'sort', 0, 100000);
  if (!sort.ok) return sort;
  return {
    ok: true,
    value: {
      title: title.value!, owner: owner as Owner, status: status as TaskStatus,
      due: due.value, note: note.value, sort: sort.value,
    },
  };
}

export interface DeliverableInput {
  type: DeliverableType;
  title: string;
  url: string | null;
  content: string | null;
  /** Null means next version for this type + title on the job; the store fills it. */
  version: number | null;
}

/**
 * Validate a deliverable body (Marco's or an agent's; status is never set here, a new
 * deliverable is always Draft). Needs an https url, text content, or both.
 */
export function parseDeliverableInput(raw: unknown): Result<DeliverableInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['type', 'title', 'url', 'content', 'version']);
  if (unknown) return err(unknown);
  if (typeof raw.type !== 'string' || !(DELIVERABLE_TYPES as readonly string[]).includes(raw.type)) {
    return err(`type must be one of ${DELIVERABLE_TYPES.join(', ')}`);
  }
  const title = textField(raw, 'title', true);
  if (!title.ok) return title;
  const content = textField(raw, 'content', false);
  if (!content.ok) return content;
  let url: string | null = null;
  if (raw.url !== undefined && raw.url !== null && raw.url !== '') {
    if (typeof raw.url !== 'string' || raw.url.length > LIMITS.url || /[\s\u0000-\u001f\u007f]/.test(raw.url)) {
      return err(`url must be an https link of at most ${LIMITS.url} characters`);
    }
    let parsed: URL;
    try { parsed = new URL(raw.url); } catch { return err('url must be an https link'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return err('url must be an https link without embedded credentials');
    }
    url = parsed.toString();
  }
  if (!url && !content.value) return err('a deliverable needs an https url, text content, or both');
  const version = intField(raw, 'version', 1, 10000);
  if (!version.ok) return version;
  return {
    ok: true,
    value: { type: raw.type as DeliverableType, title: title.value!, url, content: content.value, version: version.value },
  };
}

export interface HandoffInput {
  /** Empty means the store writes a plain default naming the client and sprint. */
  summary: string;
  nextSteps: string;
  /** Create despite missing required deliverables (Marco's call, recorded). */
  override: boolean;
}

/** Validate a handoff create body { override, summary, nextSteps }. */
export function parseHandoffInput(raw: unknown): Result<HandoffInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['override', 'summary', 'nextSteps']);
  if (unknown) return err(unknown);
  const summary = textField(raw, 'summary', false);
  if (!summary.ok) return summary;
  const nextSteps = textField(raw, 'nextSteps', false);
  if (!nextSteps.ok) return nextSteps;
  const override = raw.override === undefined ? false : raw.override;
  if (typeof override !== 'boolean') return err('override must be true or false');
  return {
    ok: true,
    value: { summary: summary.value ?? '', nextSteps: nextSteps.value ?? '', override },
  };
}

// ---------- handoff rendering ----------

export type HandoffInvoiceRef =
  | string
  | { number: string; status?: string | null; amountCents?: number | null }
  | null
  | undefined;

const BRAND_TYPES: readonly DeliverableType[] = ['Brand kit', 'Logo', 'Fonts', 'Colors', 'Guidelines'];

const CSS = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f4f2; color: #1c1c1a; font: 16px/1.55 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  main { max-width: 820px; margin: 0 auto; padding: 48px 40px 64px; background: #fff; }
  header .studio { font-size: 22px; font-weight: 700; letter-spacing: .01em; }
  header .tagline { color: #5c5c58; margin-top: 2px; }
  h1 { font-size: 30px; line-height: 1.2; margin: 36px 0 20px; }
  h2 { font-size: 19px; margin: 40px 0 12px; padding-top: 24px; border-top: 1px solid #e3e3de; }
  p { margin: 0 0 12px; }
  ul { margin: 0 0 12px; padding-left: 22px; }
  li { margin-bottom: 6px; }
  ul.check { list-style: none; padding-left: 2px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0 16px; font-size: 15px; }
  th, td { text-align: left; vertical-align: top; padding: 9px 12px; border: 1px solid #e3e3de; }
  th { background: #f4f4f2; font-weight: 600; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 32px; margin: 0 0 8px; }
  .meta dt { color: #5c5c58; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; }
  .meta dd { margin: 0 0 10px; font-weight: 600; }
  .note { color: #5c5c58; font-size: 14px; }
  .content { white-space: pre-wrap; background: #f9f9f7; border: 1px solid #e3e3de; border-radius: 6px; padding: 12px 14px; margin: 0 0 12px; font-size: 14px; }
  a { color: #1c1c1a; word-break: break-all; }
  footer { margin-top: 48px; padding-top: 20px; border-top: 1px solid #e3e3de; color: #5c5c58; font-size: 14px; }
  @media print {
    body { background: #fff; }
    main { max-width: none; padding: 0; }
    h2 { break-after: avoid; }
    table, ul { break-inside: avoid; }
  }
  @page { margin: 18mm 16mm; }
`;

/**
 * The printable handoff document: Serrano Signal letterhead, client/job/sprint/dates,
 * summary, completed checklist, deliverables with links and versions, the brand kit
 * vault (colors, fonts, logo, guidelines), screenshots, documentation, a manual
 * credentials checklist (no passwords, ever), next steps, the 14-day bug-fix support
 * window and the final invoice reference. Escapes everything, links only https URLs,
 * and throws if a bracket placeholder survives. invoiceRef defaults to the job's
 * final invoice when one exists.
 */
export function renderHandoffHtml(full: JobFull, handoff: Handoff, invoiceRef?: HandoffInvoiceRef): string {
  const { job, tasks, deliverables } = full;
  if (!isJobSprint(job.sprint)) throw new Error(`unknown sprint: ${job.sprint}`);
  const sprint = { name: JOB_SPRINT_NAMES[job.sprint] };
  const e = escapeHtml;
  const paragraphs = (s: string) => s.split('\n\n').filter(Boolean)
    .map((p) => `<p>${e(p).replace(/\n/g, '<br>')}</p>`).join('\n');
  const link = (d: Deliverable): string => {
    if (!d.url) return '';
    let ok = false;
    try { const u = new URL(d.url); ok = u.protocol === 'https:' && !u.username && !u.password; } catch { ok = false; }
    return ok ? `<a href="${e(d.url)}">${e(d.url)}</a>` : e(d.url);
  };
  const item = (d: Deliverable): string =>
    `<li><strong>${e(d.title)}</strong> (${e(d.type)}, v${d.version}, ${e(d.status)})`
    + `${d.url ? `<br>${link(d)}` : ''}`
    + `${d.content ? `<div class="content">${e(d.content)}</div>` : ''}</li>`;
  const section = (title: string, rows: Deliverable[], empty: string): string => `
<h2>${e(title)}</h2>
${rows.length ? `<ul>\n${rows.map(item).join('\n')}\n</ul>` : `<p class="note">${e(empty)}</p>`}`;

  const ordered = [...tasks].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const openCount = openTasksForCompletion(ordered, 'Delivered').length;
  const checklist = ordered.length
    ? `${openCount > 0 ? `<p class="note">Open checklist tasks remaining at handoff: ${openCount} of ${ordered.length}.</p>\n` : ''}<ul class="check">\n${ordered.map((t) =>
      `<li>${t.status === 'done' ? '☑' : '☐'} ${e(t.title)}${t.status === 'done' ? '' : ` <span class="note">(${e(t.status)})</span>`}</li>`).join('\n')}\n</ul>`
    : '<p class="note">No tasks recorded for this job.</p>';

  const deliverableRows = deliverables.length ? `
<table>
<thead><tr><th>Deliverable</th><th>Type</th><th>Version</th><th>Status</th><th>Link</th></tr></thead>
<tbody>
${deliverables.map((d) => `<tr><td>${e(d.title)}</td><td>${e(d.type)}</td><td>v${d.version}</td><td>${e(d.status)}</td><td>${d.url ? link(d) : '<span class="note">in this document</span>'}</td></tr>`).join('\n')}
</tbody>
</table>` : '<p class="note">No deliverables recorded yet.</p>';

  const brand = deliverables.filter((d) => BRAND_TYPES.includes(d.type));
  const screenshots = deliverables.filter((d) => d.type === 'Screenshots');
  const docs = deliverables.filter((d) => d.type === 'Documentation');

  const ref = invoiceRef === undefined
    ? full.invoices.find((i) => i.kind === 'final' && !i.deletedAt) ?? null
    : invoiceRef;
  const invoiceLine = ref === null
    ? 'The final invoice (50% on delivery) is sent through Stripe Invoicing.'
    : typeof ref === 'string'
      ? `Final invoice: ${e(ref)}. Invoices are sent and paid through Stripe Invoicing, due within 7 days.`
      : `Final invoice: ${e(ref.number)}`
        + `${typeof ref.amountCents === 'number' ? ` (${formatProposalPrice(ref.amountCents)})` : ''}`
        + `${ref.status ? `, status: ${e(ref.status)}` : ''}.`
        + ' Invoices are sent and paid through Stripe Invoicing, due within 7 days.';

  const agreement = full.agreement ?? null;
  const agreementLine = !agreement
    ? 'Agreement: not recorded'
    : agreement.status === 'accepted'
      ? `Agreement: accepted${agreement.acceptedDate && validDay(agreement.acceptedDate) ? ` on ${formatDay(agreement.acceptedDate)}` : ''}`
        + `${agreement.acceptedMethod ? ` (${e(agreement.acceptedMethod)})` : ''}.`
      : `Agreement: ${e(agreement.status)}`
        + `${agreement.acceptedDate && validDay(agreement.acceptedDate) ? `, accepted ${formatDay(agreement.acceptedDate)}` : ''}`
        + `${agreement.acceptedMethod ? ` (${e(agreement.acceptedMethod)})` : ''}.`;

  const missingNote = handoff.missing.length
    ? `\n<p class="note">Still outstanding at handoff: ${handoff.missing.map(e).join(', ')}.</p>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Handoff: ${e(job.client)} - ${e(sprint.name)} - Serrano Signal</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header>
<div class="studio">Serrano Signal</div>
<div class="tagline">UI/UX, Product &amp; Digital Marketing</div>
</header>
<h1>Handoff: ${e(sprint.name)} for ${e(job.client)}</h1>
<dl class="meta">
<div><dt>Client</dt><dd>${e(job.client)}</dd></div>
<div><dt>Job</dt><dd>#${job.id} (${e(job.status)})</dd></div>
<div><dt>Sprint</dt><dd>${e(sprint.name)}</dd></div>
<div><dt>Investment</dt><dd>${formatProposalPrice(job.priceCents)} (50% upfront, 50% on delivery)</dd></div>
<div><dt>Start date</dt><dd><time datetime="${e(job.startDate)}">${formatDay(job.startDate)}</time></dd></div>
<div><dt>Due date</dt><dd><time datetime="${e(job.dueDate)}">${formatDay(job.dueDate)}</time></dd></div>
</dl>
<p class="note">${agreementLine}</p>

<h2>Summary</h2>
${paragraphs(handoff.summary)}${missingNote}

<h2>Completed checklist</h2>
${checklist}

<h2>Deliverables</h2>
${deliverableRows}
${section('Brand kit', brand, 'No brand kit items in the vault for this job. Your existing brand assets stay the source of truth.')}
${section('Screenshots', screenshots, 'No screenshots attached to this handoff.')}
${section('Documentation', docs, 'No documentation attached to this handoff.')}

<h2>Credentials transferred</h2>
<p>Checked by hand at handoff. No passwords are included in this document, and none should ever travel by email or chat.</p>
<ul class="check">
<li>☐ Every account stays in the client's name</li>
<li>☐ Client confirmed access to each tool and file listed above</li>
<li>☐ Serrano Signal access removed or reduced to what the client wants kept</li>
<li>☐ Any shared secret rotated or moved into the client's password manager</li>
<li>☐ Billing for third-party tools sits with the client directly</li>
</ul>

<h2>Next steps</h2>
${paragraphs(handoff.nextSteps)}

<h2>Support</h2>
<p>If you spot a broken link, a prototype interaction issue, or a tracking error in what was delivered within 14 days of handoff, tell me and I will fix it. That 14-day bug-fix support window starts at handoff. New work or scope changes are quoted separately in writing before they begin.</p>
<p><strong>Ownership and handoff:</strong> your site, domain, source files, and accounts are yours. At Launch, production hosting is client-owned with zero hosting markup, your domain is bought direct from the registrar with no markup, DNS covers web records only (A/CNAME) through delegate access with email records (MX/TXT) left untouched, and source repository / project files transfer on final payment with secrets removed and a handoff document. Form submissions route to your inbox and analytics live in your account.</p>
<p><strong>After the 14-day window:</strong> choose self-managed at $0/month to Serrano Signal (small changes $75 per small change), or the $99/month Care Plan billed automatically via Stripe Subscription (managed hosting oversight, SSL and uptime checks, up to 2 small updates per month with no rollover, monthly snapshot, bug fixes while subscribed, agent profile updates inside monthly updates). Cancel the Care Plan with at least 7 days' notice before your next billing cycle.</p>
<p><strong>Calls:</strong> Marco Serrano runs kickoff, walkthrough, and close calls. Milestone updates include a recorded screen walkthrough checked for smooth playback.</p>

<h2>Final invoice</h2>
<p>${invoiceLine}</p>

<h2>Contact</h2>
<p>Marco Serrano, Serrano Signal (Orlando, FL)<br>
Email: <a href="mailto:${STUDIO_EMAIL}">${STUDIO_EMAIL}</a></p>

<footer>Serrano Signal - Handoff for ${e(job.client)}, ${e(sprint.name)}, job #${job.id} (${e(handoff.status)}).</footer>
</main>
</body>
</html>
`;
  const leftover = html.match(PLACEHOLDER);
  if (leftover) throw new Error(`handoff still contains a bracket placeholder: ${leftover[0]}`);
  return html;
}
