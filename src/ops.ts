// 3.2: ops layer shared by the dashboard page, the Worker and the tests.
// Inbox state (snooze / reviewed / notification reads), message sends with a
// reply-due date, templates, the runner heartbeat and auto-scorecards.
// Pure: no DOM, no storage, the clock is passed in. Nothing here sends anything;
// a "send" record is Marco saying he sent it himself, outside the app.
import { addBusinessDays, etDay, weekOf, type Tap } from './dashboard-taps.ts';
import type { Result } from './dashboard-model.ts';
import { emptyAutomation, type AutomationState } from './automation.ts';

const err = (error: string): Result<never> => ({ ok: false, error });
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Inbox item keys: proposal:12, agreement:7, message:comm-id, deliverable:3:9,
 *  invoice:4, handoff:5, sync:2, conflict:prospect:x, followup:comm-id. */
export const INBOX_KEY = /^(proposal|agreement|invoice|handoff|sync):[1-9]\d{0,15}$|^(deliverable):[1-9]\d{0,15}:[1-9]\d{0,15}$|^(message|followup|conflict):(comm|prospect|project):[a-z0-9][a-z0-9-]{0,79}$|^(message|followup):[a-z0-9][a-z0-9-]{0,79}$/;
export const isInboxKey = (v: unknown): v is string => typeof v === 'string' && INBOX_KEY.test(v);

export const SEND_KINDS = ['log-as-sent', 'actually-sent', 'reply'] as const;
export type SendKind = (typeof SEND_KINDS)[number];
export const SEND_OUTCOMES = ['Awaiting reply', 'Replied', 'Booked call', 'No reply', 'Declined', 'Other'] as const;

export interface MessageSend {
  id: number;
  /** comm:<id>, prospect:<id> or job:<id> */
  key: string;
  channel: string;
  /** YYYY-MM-DD Marco sent it (ET) */
  sentDate: string;
  /** sentDate + 3 business days */
  replyDue: string;
  template: string | null;
  /** 3.4.6 additive: exact logged copy, resolved recipient, send kind and outcome. */
  body?: string | null;
  recipient?: string | null;
  sendKind?: SendKind;
  outcome?: string | null;
  createdAt: number;
}

export interface RunnerStatus {
  /** When the runner last checked in (ms), null = never */
  lastRunAt: number | null;
  queueDepth: number;
  researchPending: number;
  agentTasks: number;
  note: string | null;
}

export interface BotTokenReadiness {
  sharedTokenSet: boolean;
  perBotConfigured: number;
  perBotTotal: number;
  requireBotTokens: boolean;
}

export interface OpsState {
  /** inbox key -> wake time (ms). Snoozed items leave the count until then. */
  snoozes: Record<string, number>;
  /** inbox key -> when Marco opened it. Proposals/handoffs need this to approve. */
  reviewed: Record<string, number>;
  /** notification key -> when Marco marked it read */
  notifRead: Record<string, number>;
  sends: MessageSend[];
  /** 3.3: Marco tapped Sync now; the agent box picks this up on its next check. */
  syncRequestedAt: number | null;
  runner: RunnerStatus | null;
  botTokens: BotTokenReadiness | null;
  automation: AutomationState;
}
export const emptyOps = (): OpsState => ({ snoozes: {}, reviewed: {}, notifRead: {}, sends: [], syncRequestedAt: null, runner: null, botTokens: null, automation: emptyAutomation() });

/** Minimal invoice facts the dashboard needs (scorecards, overdue, notifications). */
export interface InvoiceFact {
  id: number; number: string; client: string; amountCents: number;
  status: string; issuedDate: string; dueDate: string; paidDate: string | null;
  createdAt: number; test?: boolean; deletedAt?: number | null; currency?:string; country?:string|null; timezone?:string;
}

// ---------- inbox ordering: money and age ----------

/**
 * One sort score for every inbox row: dollars at stake plus $25 per day waited.
 * A $1,500 proposal from yesterday outranks a $400 one from last week; a $0 row
 * waiting 60 days ties a fresh $1,500 row, so nothing rots at the bottom forever.
 */
export const inboxScore = (valueCents: number, createdAt: number, now: number): number =>
  Math.max(0, valueCents) / 100 + Math.max(0, (now - createdAt) / 86_400_000) * 25;

export function ageLabel(createdAt: number, now: number): string {
  const ms = Math.max(0, now - createdAt);
  const d = Math.floor(ms / 86_400_000);
  if (d >= 1) return d === 1 ? '1 day old' : `${d} days old`;
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return h === 1 ? '1 hour old' : `${h} hours old`;
  const m = Math.floor(ms / 60_000);
  return m <= 1 ? 'just now' : `${m} min old`;
}
export const ageTone = (createdAt: number, now: number): 'alert' | 'warn' | 'plain' => {
  const d = (now - createdAt) / 86_400_000;
  return d >= 7 ? 'alert' : d >= 2 ? 'warn' : 'plain';
};

// ---------- ops writes (validated here, stored by worker/ops-store.ts) ----------

export type OpsAction =
  | { action: 'snooze'; key: string; days: 1 | 7 }
  | { action: 'unsnooze'; key: string }
  | { action: 'reviewed'; key: string }
  | { action: 'notif-read'; key: string }
  | { action: 'notif-read-all'; keys: string[] }
  | { action: 'sync-request' };

export function parseOpsInput(raw: unknown): Result<OpsAction> {
  if (!isObj(raw)) return err('body must be a JSON object');
  for (const k of Object.keys(raw)) if (!['action', 'key', 'days', 'keys'].includes(k)) return err(`unknown field: ${k}`);
  const a = raw.action;
  if (a === 'sync-request') return { ok: true, value: { action: a } };
  if (a === 'notif-read-all') {
    if (!Array.isArray(raw.keys) || raw.keys.length > 200 || !raw.keys.every((k) => typeof k === 'string' && k.length <= 120)) {
      return err('keys must be a list of at most 200 notification keys');
    }
    return { ok: true, value: { action: a, keys: raw.keys as string[] } };
  }
  if (a !== 'snooze' && a !== 'unsnooze' && a !== 'reviewed' && a !== 'notif-read') return err('action must be snooze, unsnooze, reviewed, notif-read, notif-read-all or sync-request');
  if (a === 'notif-read') {
    if (typeof raw.key !== 'string' || !raw.key || raw.key.length > 120) return err('key is required');
    return { ok: true, value: { action: a, key: raw.key } };
  }
  if (!isInboxKey(raw.key)) return err('key must be an inbox key like proposal:12');
  if (a === 'snooze') {
    if (raw.days !== 1 && raw.days !== 7) return err('snooze days must be 1 or 7');
    return { ok: true, value: { action: a, key: raw.key, days: raw.days } };
  }
  return { ok: true, value: { action: a, key: raw.key } };
}

// ---------- message templates + mark sent ----------

export const MESSAGE_TEMPLATES = [
  {
    id: 'follow-up', label: 'Follow-up',
    body: 'Hi {name}, quick follow-up on my last note. Still happy to take a look at {project} and share what I would fix first. No pressure either way, just say the word and I will send a short plan.',
  },
  {
    id: 'proposal-sent', label: 'Proposal sent',
    body: 'Hi {name}, I just sent over the proposal for {project}. It starts with a small first sprint so you can see the work before committing to more. Happy to walk through it on a short call, or answer questions here. What works best?',
  },
  {
    id: 'check-in', label: 'Check-in',
    body: 'Hi {name}, checking in on {project}. Anything change on your end since we last talked? If timing is off, no worries. I can check back when it suits you better.',
  },
] as const;
export type TemplateId = (typeof MESSAGE_TEMPLATES)[number]['id'];

/**
 * 3.3 greeting fix: only a person's first name may greet. A business name
 * ("Example River Florist"), a multi-word string, or anything with digits or
 * business words falls back to "there", so a template never opens
 * "Hi Example River Florist,". Pass contactName only when it is a person.
 */
const BUSINESS_WORDS = /\b(?:llc|inc|corp|company|studio|shop|store|bakery|florist|salon|clinic|dental|grooming|repair|cafe|restaurant|group|signal|labs?|works|co)\b/i;
export function greetingName(name?: string | null): string {
  const n = (name ?? '').trim().replace(/\s+/g, ' ');
  if (!n || /\d/.test(n) || BUSINESS_WORDS.test(n)) return 'there';
  const words = n.split(' ');
  if (words.length > 2) return 'there';
  const first = words[0].replace(/[^A-Za-z'-]/g, '');
  return first.length >= 2 ? first : 'there';
}
export function renderTemplate(id: string, vars: { name?: string; project?: string }): string {
  const t = MESSAGE_TEMPLATES.find((x) => x.id === id) ?? MESSAGE_TEMPLATES[0];
  return t.body
    .replaceAll('{name}', greetingName(vars.name))
    .replaceAll('{project}', vars.project?.trim() || 'your project');
}

export const SEND_CHANNELS = ['Email', 'DM', 'Text', 'In person', 'Other'] as const;
/** Reply is due 3 business days after Marco sends, unless they reply first. */
export const REPLY_DUE_BUSINESS_DAYS = 3;
export const replyDueFor = (sentDate: string): string => addBusinessDays(sentDate, REPLY_DUE_BUSINESS_DAYS);

export interface SendInput {
  key: string;
  channel: string;
  sentDate: string;
  template: string | null;
  body?: string | null;
  recipient?: string | null;
  sendKind?: SendKind;
  outcome?: string | null;
}
function cleanSendLine(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim();
}
function cleanSendBlock(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
export function parseSendInput(raw: unknown, now: number): Result<SendInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  for (const k of Object.keys(raw)) if (!['key', 'channel', 'sentDate', 'template', 'body', 'recipient', 'sendKind', 'outcome'].includes(k)) return err(`unknown field: ${k}`);
  if (typeof raw.key !== 'string' || !/^(?:(?:comm|prospect):[a-z0-9][a-z0-9-]{0,79}|job:[1-9]\d{0,15})$/.test(raw.key)) return err('key must look like comm:<id>, prospect:<id> or job:<id>');
  if (typeof raw.channel !== 'string' || !(SEND_CHANNELS as readonly string[]).includes(raw.channel)) return err(`channel must be one of ${SEND_CHANNELS.join(', ')}`);
  const today = etDay(now);
  const sentDate = raw.sentDate === undefined || raw.sentDate === '' ? today : raw.sentDate;
  if (typeof sentDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(sentDate)) return err('sentDate must be YYYY-MM-DD');
  if (sentDate > today) return err('sentDate cannot be in the future');
  const template = raw.template === undefined || raw.template === null || raw.template === '' ? null : raw.template;
  if (template !== null && !MESSAGE_TEMPLATES.some((t) => t.id === template)) return err('unknown template');
  let body: string | null = null;
  if (raw.body !== undefined && raw.body !== null && raw.body !== '') {
    if (typeof raw.body !== 'string') return err('body must be text');
    body = cleanSendBlock(raw.body) || null;
    if (body && body.length > 4000) return err('body must be at most 4000 characters');
  }
  let recipient: string | null = null;
  if (raw.recipient !== undefined && raw.recipient !== null && raw.recipient !== '') {
    if (typeof raw.recipient !== 'string') return err('recipient must be text');
    recipient = cleanSendLine(raw.recipient) || null;
    if (recipient && recipient.length > 120) return err('recipient must be at most 120 characters');
  }
  let sendKind: SendKind = 'log-as-sent';
  if (raw.sendKind !== undefined && raw.sendKind !== null && raw.sendKind !== '') {
    if (typeof raw.sendKind !== 'string' || !(SEND_KINDS as readonly string[]).includes(raw.sendKind)) {
      return err(`sendKind must be one of ${SEND_KINDS.join(', ')}`);
    }
    sendKind = raw.sendKind as SendKind;
  }
  let outcome: string | null = null;
  if (raw.outcome !== undefined && raw.outcome !== null && raw.outcome !== '') {
    if (typeof raw.outcome !== 'string') return err('outcome must be text');
    outcome = cleanSendLine(raw.outcome) || null;
    if (outcome && outcome.length > 200) return err('outcome must be at most 200 characters');
  }
  return { ok: true, value: { key: raw.key, channel: raw.channel, sentDate, template: template as string | null, body, recipient, sendKind, outcome } };
}

// ---------- runner heartbeat (agent API, shared token) ----------

export function parseHeartbeat(raw: unknown): Result<Omit<RunnerStatus, 'lastRunAt'>> {
  if (!isObj(raw)) return err('body must be a JSON object');
  for (const k of Object.keys(raw)) if (!['queueDepth', 'researchPending', 'agentTasks', 'note'].includes(k)) return err(`unknown field: ${k}`);
  const n = (v: unknown, name: string): Result<number> =>
    v === undefined ? { ok: true, value: 0 }
      : typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000 ? { ok: true, value: v }
        : err(`${name} must be a whole number from 0 to 100000`);
  const q = n(raw.queueDepth, 'queueDepth'); if (!q.ok) return q;
  const r = n(raw.researchPending, 'researchPending'); if (!r.ok) return r;
  const t = n(raw.agentTasks, 'agentTasks'); if (!t.ok) return t;
  const note = raw.note === undefined || raw.note === null ? null
    : typeof raw.note === 'string' && raw.note.length <= 200 ? raw.note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || null
      : undefined;
  if (note === undefined) return err('note must be text of at most 200 characters');
  return { ok: true, value: { queueDepth: q.value || r.value + t.value, researchPending: r.value, agentTasks: t.value, note } };
}

// ---------- auto-scorecards ----------

export interface AutoWeek {
  /** Monday YYYY-MM-DD */
  week: string;
  prospects: number;
  sent: number;
  replies: number;
  proposals: number;
  proposalsApproved: number;
  agreementsAccepted: number;
  jobsStarted: number;
  deliverablesApproved: number;
  paidCents: number;
  hours: number;
}

interface ScorecardInputs {
  prospects: { id?: string; found: string | null; test: boolean }[];
  communications?: { id: string; test: boolean }[];
  proposals: { prospectKey?: string; createdAt: number | null; status: string; updatedAt: number | null }[];
  agreements: { prospectKey?: string; status: string; acceptedDate: string | null; updatedAt: number }[];
  jobs: {
    job: { id?: number; prospectKey?: string | null; test?: boolean; createdAt: number };
    deliverables: { status: string; updatedAt: number }[];
    events: { kind: string; at: number }[];
  }[];
  invoices: InvoiceFact[];
  taps: Tap[];
  sends: MessageSend[];
}

/**
 * The scorecard, counted from the records themselves: prospects found, sends
 * Marco logged, replies logged, proposals generated/approved, agreements accepted,
 * jobs started, deliverables approved, invoice money paid, hours logged. No manual
 * entry; a number is 0 only when the records say so. Sample/test and deleted records
 * are excluded.
 */
export function autoScorecards(input: ScorecardInputs, now: number, weeks = 8): AutoWeek[] {
  const thisWeek = weekOf(etDay(now));
  const out: AutoWeek[] = [];
  const byWeek = new Map<string, AutoWeek>();
  for (let i = 0; i < weeks; i++) {
    const [y, m, d] = thisWeek.split('-').map(Number);
    const week = new Date(Date.UTC(y, m - 1, d - i * 7)).toISOString().slice(0, 10);
    const w: AutoWeek = { week, prospects: 0, sent: 0, replies: 0, proposals: 0, proposalsApproved: 0, agreementsAccepted: 0, jobsStarted: 0, deliverablesApproved: 0, paidCents: 0, hours: 0 };
    out.push(w); byWeek.set(week, w);
  }
  const testProspectKeys = new Set(input.prospects.filter((p) => p.test && p.id).map((p) => `prospect:${p.id}`));
  const testCommKeys = new Set((input.communications ?? []).filter((c) => c.test).map((c) => `comm:${c.id}`));
  const testJobKeys = new Set(
    input.jobs
      .filter((j) => j.job.test === true || (j.job.prospectKey && testProspectKeys.has(j.job.prospectKey)))
      .filter((j) => j.job.id !== undefined)
      .map((j) => `job:${j.job.id}`),
  );
  const isTestKey = (k: string) => testProspectKeys.has(k) || testCommKeys.has(k) || testJobKeys.has(k);
  const at = (ms: number | null | undefined) => (ms ? byWeek.get(weekOf(etDay(ms))) : undefined);
  const on = (day: string | null | undefined) => (day ? byWeek.get(weekOf(day)) : undefined);
  const sentWeekKeys = new Set<string>();
  const replyWeekKeys = new Set<string>();
  for (const p of input.prospects) if (!p.test) { const w = on(p.found); if (w) w.prospects++; }
  for (const s of input.sends) {
    if (isTestKey(s.key)) continue;
    const w = on(s.sentDate);
    if (!w) continue;
    if (s.sendKind === 'reply') {
      const rk = `${s.key}|${w.week}`;
      if (!replyWeekKeys.has(rk)) { replyWeekKeys.add(rk); w.replies++; }
    } else {
      w.sent++;
      sentWeekKeys.add(`${s.key}|${w.week}`);
    }
  }
  for (const t of input.taps) {
    if (t.undoneAt || isTestKey(t.key)) continue;
    if (t.kind === 'sent') {
      const w = at(t.at);
      if (w) {
        const sk = `${t.key}|${w.week}`;
        if (!sentWeekKeys.has(sk)) { sentWeekKeys.add(sk); w.sent++; }
      }
    }
    if (t.kind === 'replied') {
      const w = at(t.at);
      if (w) {
        const rk = `${t.key}|${w.week}`;
        if (!replyWeekKeys.has(rk)) { replyWeekKeys.add(rk); w.replies++; }
      }
    }
    if (t.kind === 'hours' && t.value && 'hours' in t.value) { const w = on(t.value.week); if (w) w.hours += t.value.hours; }
  }
  for (const p of input.proposals) {
    if (p.prospectKey && testProspectKeys.has(p.prospectKey)) continue;
    const w = at(p.createdAt); if (w) w.proposals++;
    if (p.status === 'approved' || p.status === 'sent') { const a = at(p.updatedAt ?? p.createdAt); if (a) a.proposalsApproved++; }
  }
  for (const a of input.agreements) {
    if (a.prospectKey && testProspectKeys.has(a.prospectKey)) continue;
    if (a.status === 'accepted') { const w = on(a.acceptedDate) ?? at(a.updatedAt); if (w) w.agreementsAccepted++; }
  }
  for (const j of input.jobs) {
    if (j.job.test === true || (j.job.prospectKey && testProspectKeys.has(j.job.prospectKey))) continue;
    const w = at(j.job.createdAt); if (w) w.jobsStarted++;
    for (const d of j.deliverables) if (d.status === 'Approved' || d.status === 'Delivered') { const x = at(d.updatedAt); if (x) x.deliverablesApproved++; }
  }
  for (const inv of input.invoices) if (!inv.test && !inv.deletedAt && inv.status === 'paid' && inv.paidDate) { const w = on(inv.paidDate); if (w) w.paidCents += inv.amountCents; }
  return out;
}

export const paidTotalCents = (invoices: readonly InvoiceFact[]): number =>
  invoices.filter((i) => !i.test && !i.deletedAt && i.status === 'paid').reduce((n, i) => n + i.amountCents, 0);
export const outstandingCents = (invoices: readonly InvoiceFact[]): number =>
  invoices.filter((i) => !i.test && !i.deletedAt && i.status === 'sent').reduce((n, i) => n + i.amountCents, 0);
