// 3.1 preview: the job tables' SQL, kept pure like proposal-store/invoice-store so
// node can run the same statements against node:sqlite (scripts/test-job.mjs) that
// the Durable Object runs. Additive tables only: job, job_task, deliverable, handoff,
// client_event, plus job_invoice linking a job to its deposit/final invoices (the
// invoice table itself is untouched). A sync never touches any of them and older
// code ignores them. Every mutation writes one client_event with its actor, Marco
// or Agent; agent submissions are always Draft, and nothing here sends anything.
import {
  FOLLOWUP_DAYS, FOLLOWUP_TASK_TITLE, canTransitionDeliverable, canTransitionHandoff,
  JOB_SPRINT_NAMES, canTransitionJob, missingDeliverables, openTasksForCompletion, seedTasks, splitCents, sprintDueDate,
  type ApprovalInvoice, type ClientEvent, type Deliverable, type DeliverableInput,
  type DeliverableStatus, type DeliverableType, type Handoff, type HandoffInput,
  type HandoffStatus, type InvoiceKind, type Job, type JobFull, type JobInput,
  type Ga4Input, type JobSprint, type JobStatus, type JobTask, type Owner, type TaskInput, type TaskStatus,
  defaultGa4Events, defaultPhase, finalPhase, isJobPhase,
} from '../src/job';
import { SPRINTS, addDays, etToday } from '../src/proposal';
import { createInvoice, ensureInvoiceSchema, invoiceById } from './invoice-store';
import { ensureProposalSchema, getProposalDraft } from './proposal-store';
import {
  acceptedAgreementForProposal, ensureAgreementSchema, latestAgreementForProposal,
} from './agreement-store';
import type { Invoice } from '../src/invoicing-model';
import type { Q } from './tap-store';
import { currencyOr, timeZoneOr } from '../src/intl';

export function ensureJobSchema(q: Q): void {
  ensureInvoiceSchema(q);
  ensureProposalSchema(q);
  ensureAgreementSchema(q);
  q(`CREATE TABLE IF NOT EXISTS job (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client TEXT NOT NULL,
    prospect_key TEXT,
    proposal_id INTEGER,
    sprint TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    status TEXT NOT NULL,
    start_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  // additive 3.1 fixes: phase + GA4 settings on existing job tables
  const jobCols = (q(`PRAGMA table_info(job)`) as { name: string }[]).map((c) => c.name);
  if (!jobCols.includes('phase')) q(`ALTER TABLE job ADD COLUMN phase TEXT`);
  if (!jobCols.includes('ga4_measurement_id')) q(`ALTER TABLE job ADD COLUMN ga4_measurement_id TEXT`);
  if (!jobCols.includes('ga4_connected')) q(`ALTER TABLE job ADD COLUMN ga4_connected INTEGER NOT NULL DEFAULT 0`);
  if (!jobCols.includes('ga4_events')) q(`ALTER TABLE job ADD COLUMN ga4_events TEXT`);
  for(const col of ['country','timezone','currency','language','phone_code','address_country','async_note']) if(!jobCols.includes(col)) q(`ALTER TABLE job ADD COLUMN ${col} TEXT`);
  if (!jobCols.includes('test')) q(`ALTER TABLE job ADD COLUMN test INTEGER NOT NULL DEFAULT 0`);
  q(`CREATE INDEX IF NOT EXISTS job_status ON job (status, created_at DESC, id DESC)`);
  q(`CREATE INDEX IF NOT EXISTS job_proposal ON job (proposal_id) WHERE proposal_id IS NOT NULL`);
  q(`CREATE TABLE IF NOT EXISTS job_task (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    owner TEXT NOT NULL,
    status TEXT NOT NULL,
    due TEXT,
    note TEXT,
    sort INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
  )`);
  q(`CREATE INDEX IF NOT EXISTS job_task_job ON job_task (job_id, sort, id)`);
  q(`CREATE TABLE IF NOT EXISTS deliverable (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT,
    content TEXT,
    version INTEGER NOT NULL,
    added_by TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS deliverable_job ON deliverable (job_id, created_at, id)`);
  q(`CREATE TABLE IF NOT EXISTS handoff (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    summary TEXT NOT NULL,
    next_steps TEXT NOT NULL,
    missing TEXT NOT NULL,
    override INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS handoff_job ON handoff (job_id, created_at DESC, id DESC)`);
  q(`CREATE TABLE IF NOT EXISTS client_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER,
    prospect_key TEXT,
    kind TEXT NOT NULL,
    label TEXT NOT NULL,
    actor TEXT NOT NULL,
    at INTEGER NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS client_event_job ON client_event (job_id, id)`);
  q(`CREATE TABLE IF NOT EXISTS job_invoice (
    job_id INTEGER NOT NULL,
    invoice_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    PRIMARY KEY (job_id, kind),
    UNIQUE (invoice_id)
  )`);
}

// ---------- row shapes ----------

const JOB_COLS = `id, client, prospect_key, proposal_id, sprint, price_cents, status,
  start_date, due_date, test, created_at, updated_at, phase, ga4_measurement_id, ga4_connected, ga4_events, country, timezone, currency, language, phone_code, address_country, async_note`;
type JobRow = {
  id: number; client: string; prospect_key: string | null; proposal_id: number | null;
  sprint: string; price_cents: number; status: string; start_date: string; due_date: string; test: number;
  created_at: number; updated_at: number;
  phase: string | null; ga4_measurement_id: string | null; ga4_connected: number; ga4_events: string | null; country:string|null; timezone:string|null; currency:string|null; language:string|null; phone_code:string|null; address_country:string|null; async_note:string|null;
};
const parseGa4Events = (raw: string | null) => {
  try { const v = JSON.parse(raw ?? ''); if (Array.isArray(v) && v.length === 3) return v; } catch { /* default */ }
  return defaultGa4Events();
};
const toJob = (r: JobRow): Job => ({
  phase: r.phase && isJobPhase(r.sprint as JobSprint, r.phase) ? r.phase : defaultPhase(r.sprint as JobSprint),
  ga4: { measurementId: r.ga4_measurement_id, connected: Number(r.ga4_connected) === 1, events: parseGa4Events(r.ga4_events) },
  id: Number(r.id), client: r.client, prospectKey: r.prospect_key,
  proposalId: r.proposal_id === null ? null : Number(r.proposal_id),
  sprint: r.sprint as JobSprint, priceCents: Number(r.price_cents), status: r.status as JobStatus,
  startDate: r.start_date, dueDate: r.due_date, test: Number(r.test) === 1,
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), country:r.country??'United States', timezone:timeZoneOr(r.timezone), currency:currencyOr(r.currency), language:r.language??'en', phoneCode:r.phone_code??'+1', addressCountry:r.address_country??r.country??'United States', asyncNote:r.async_note??null,
});

const TASK_COLS = `id, job_id, title, owner, status, due, note, sort, created_at, updated_at, completed_at`;
type TaskRow = {
  id: number; job_id: number; title: string; owner: string; status: string;
  due: string | null; note: string | null; sort: number;
  created_at: number; updated_at: number; completed_at: number | null;
};
const toTask = (r: TaskRow): JobTask => ({
  id: Number(r.id), jobId: Number(r.job_id), title: r.title, owner: r.owner as Owner,
  status: r.status as TaskStatus, due: r.due, note: r.note, sort: Number(r.sort),
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  completedAt: r.completed_at === null ? null : Number(r.completed_at),
});

const DELIV_COLS = `id, job_id, type, title, url, content, version, added_by, status, created_at, updated_at`;
type DelivRow = {
  id: number; job_id: number; type: string; title: string; url: string | null;
  content: string | null; version: number; added_by: string; status: string;
  created_at: number; updated_at: number;
};
const toDeliverable = (r: DelivRow): Deliverable => ({
  id: Number(r.id), jobId: Number(r.job_id), type: r.type as DeliverableType, title: r.title,
  url: r.url, content: r.content, version: Number(r.version), addedBy: r.added_by as Owner,
  status: r.status as DeliverableStatus,
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
});

const HANDOFF_COLS = `id, job_id, status, summary, next_steps, missing, override, created_at, updated_at`;
type HandoffRow = {
  id: number; job_id: number; status: string; summary: string; next_steps: string;
  missing: string; override: number; created_at: number; updated_at: number;
};
const toHandoff = (r: HandoffRow): Handoff => {
  let missing: DeliverableType[] = [];
  try { missing = JSON.parse(r.missing) as DeliverableType[]; } catch { /* stored by us, so never */ }
  return {
    id: Number(r.id), jobId: Number(r.job_id), status: r.status as HandoffStatus,
    summary: r.summary, nextSteps: r.next_steps, missing: Array.isArray(missing) ? missing : [],
    override: Number(r.override) === 1,
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  };
};

type EventRow = {
  id: number; job_id: number | null; prospect_key: string | null;
  kind: string; label: string; actor: string; at: number;
};
const toEvent = (r: EventRow): ClientEvent => ({
  id: Number(r.id), jobId: r.job_id === null ? null : Number(r.job_id),
  prospectKey: r.prospect_key, kind: r.kind, label: r.label, actor: r.actor, at: Number(r.at),
});

// ---------- events ----------

/** Append one client_event. Every mutation in this file logs through here. */
export function logEvent(
  q: Q, jobId: number | null, prospectKey: string | null,
  kind: string, label: string, actor: Owner, now: number,
): ClientEvent {
  const id = Number(q(
    `INSERT INTO client_event (job_id, prospect_key, kind, label, actor, at)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    jobId, prospectKey, kind, label, actor, now,
  )[0].id);
  return { id, jobId, prospectKey, kind, label, actor, at: now };
}

/** One job's events, oldest first, newest 500 kept in view. */
export function listEvents(q: Q, jobId: number, limit = 500): ClientEvent[] {
  const cap = Math.min(2000, Math.max(1, Math.floor(limit) || 500));
  const rows = q(
    `SELECT id, job_id, prospect_key, kind, label, actor, at FROM client_event
     WHERE job_id = ? ORDER BY id DESC LIMIT ?`, jobId, cap,
  ) as unknown as EventRow[];
  return rows.map(toEvent).reverse();
}

// ---------- reads ----------

export function getJob(q: Q, id: number): Job | null {
  const r = (q(`SELECT ${JOB_COLS} FROM job WHERE id = ?`, id) as unknown as JobRow[])[0];
  return r ? toJob(r) : null;
}

export const listTasks = (q: Q, jobId: number): JobTask[] =>
  (q(`SELECT ${TASK_COLS} FROM job_task WHERE job_id = ? ORDER BY sort, id`, jobId) as unknown as TaskRow[]).map(toTask);

export const listDeliverables = (q: Q, jobId: number): Deliverable[] =>
  (q(`SELECT ${DELIV_COLS} FROM deliverable WHERE job_id = ? ORDER BY created_at, id`, jobId) as unknown as DelivRow[]).map(toDeliverable);

/** Newest first, so the current handoff is handoffs[0]. */
export const listHandoffs = (q: Q, jobId: number): Handoff[] =>
  (q(`SELECT ${HANDOFF_COLS} FROM handoff WHERE job_id = ? ORDER BY created_at DESC, id DESC`, jobId) as unknown as HandoffRow[]).map(toHandoff);

export function getHandoff(q: Q, id: number): Handoff | null {
  const r = (q(`SELECT ${HANDOFF_COLS} FROM handoff WHERE id = ?`, id) as unknown as HandoffRow[])[0];
  return r ? toHandoff(r) : null;
}

function jobInvoices(q: Q, jobId: number): JobFull['invoices'] {
  const rows = q(
    `SELECT i.id AS id, i.number AS number, ji.kind AS kind, i.status AS status,
            i.amount_cents AS amount_cents, i.deleted_at AS deleted_at
     FROM job_invoice ji JOIN invoice i ON i.id = ji.invoice_id
     WHERE ji.job_id = ?
     ORDER BY CASE ji.kind WHEN 'deposit' THEN 0 ELSE 1 END, i.id`, jobId,
  ) as { id: number; number: string; kind: string; status: string; amount_cents: number; deleted_at: number | null }[];
  return rows.map((r) => ({
    id: Number(r.id), number: r.number, kind: r.kind === 'deposit' || r.kind === 'final' ? r.kind : null,
    status: r.status, amountCents: Number(r.amount_cents), deletedAt: r.deleted_at === null ? null : Number(r.deleted_at),
  }));
}

/** One job with everything the dashboard shows for it, or null. */
export function getJobFull(q: Q, id: number): JobFull | null {
  const job = getJob(q, id);
  if (!job) return null;
  return {
    job,
    tasks: listTasks(q, id),
    deliverables: listDeliverables(q, id),
    handoffs: listHandoffs(q, id),
    events: listEvents(q, id),
    invoices: jobInvoices(q, id),
    agreement: job.proposalId !== null ? latestAgreementForProposal(q, job.proposalId) : null,
  };
}

/** Every job, newest first, fully assembled. */
export function listJobs(q: Q): JobFull[] {
  const ids = (q(`SELECT id FROM job ORDER BY created_at DESC, id DESC`) as { id: number }[])
    .map((r) => Number(r.id));
  return ids.map((id) => getJobFull(q, id)!).filter(Boolean);
}

/** Draft invoices waiting on Marco, newest first. Drafts are never auto-sent. */
export function listApprovalInvoices(q: Q): ApprovalInvoice[] {
  const rows = q(
    `SELECT id, number, client, amount_cents, status, created_at, due_date,
            (SELECT test FROM job WHERE id = (SELECT job_id FROM job_invoice WHERE invoice_id = invoice.id)) AS job_test
     FROM invoice
     WHERE status = 'draft' AND deleted_at IS NULL ORDER BY created_at DESC, id DESC`,
  ) as { id: number; number: string; client: string; amount_cents: number; status: string; created_at: number; due_date: string; job_test: number | null }[];
  return rows.map((r) => ({
    id: Number(r.id), number: r.number, client: r.client,
    amountCents: Number(r.amount_cents), status: r.status,
    test: Number(r.job_test) === 1,
    createdAt: Number(r.created_at), dueDate: r.due_date,
  }));
}

// ---------- create ----------

export type CreateJobResult =
  | { job: JobFull }
  | { error: string; agreementRequired?: true };

/**
 * Create a job and seed its tasks from the sprint scope. With a proposalId the
 * proposal must exist and be approved or sent, and its sprint, price and prospect
 * win; a sprint in the body that disagrees is refused. A proposal job also needs
 * an accepted agreement: without one the create is refused with
 * agreementRequired unless Marco set agreementOverride, which is logged as an
 * agreement.override client event. Manual jobs (no proposal) have no gate.
 * Manual create defaults the price to the v5.4 sprint price (Discovery $600,
 * founding Discovery $400 when founding is set, Design $1,500, Launch $900).
 * Marketing Strategy is internal/unconfirmed and requires a Marco-entered priceCents.
 */
export function createJob(q: Q, input: JobInput, now: number, actor: Owner = 'Marco', opts: { prospectTest?: boolean; prospectAsyncNote?: string | null } = {}): CreateJobResult {
  let { client, prospectKey, sprint, priceCents } = input;
  let { country, timezone, currency, language, phoneCode, addressCountry, asyncNote } = input;
  if (!asyncNote && opts.prospectAsyncNote) asyncNote = opts.prospectAsyncNote;
  let agreementOverridden = false;
  if (input.proposalId !== null) {
    const proposal = getProposalDraft(q, input.proposalId);
    if (!proposal) return { error: `no such proposal: ${input.proposalId}` };
    if (proposal.status !== 'approved' && proposal.status !== 'sent') {
      return { error: `proposal ${input.proposalId} is ${proposal.status}; a job needs an approved or sent proposal` };
    }
    if (sprint && sprint !== proposal.sprint) {
      return { error: `sprint ${sprint} does not match the proposal sprint ${proposal.sprint}` };
    }
    if (prospectKey && prospectKey !== proposal.prospectKey) {
      return { error: `prospectKey ${prospectKey} does not match the proposal prospect ${proposal.prospectKey}` };
    }
    sprint = proposal.sprint;
    priceCents = proposal.priceCents;
    agreementOverridden = !acceptedAgreementForProposal(q, input.proposalId);
    if (agreementOverridden && !input.agreementOverride) {
      return {
        error: `proposal ${input.proposalId} has no accepted agreement; record the client's acceptance first, or create the job with agreementOverride`,
        agreementRequired: true,
      };
    }
    prospectKey = prospectKey ?? proposal.prospectKey;
    client = client ?? proposal.company ?? proposal.clientName;
    if (proposal.country && country === 'United States') country = proposal.country;
    if (proposal.timezone && timezone === 'America/New_York') timezone = proposal.timezone;
    if (proposal.currency && currency === 'USD') currency = proposal.currency;
    if (proposal.language && language === 'en') language = proposal.language;
    if (proposal.phoneCode && phoneCode === '+1') phoneCode = proposal.phoneCode;
    if (proposal.addressCountry && addressCountry === 'United States') addressCountry = proposal.addressCountry;
    if (proposal.asyncNote && !asyncNote) asyncNote = proposal.asyncNote;
  }
  if (!sprint) return { error: 'sprint is required' };
  if (!client) return { error: 'client is required' };
  if (input.founding && sprint !== 'discovery') {
    return { error: 'the founding rate only applies to the Discovery Sprint' };
  }
  if (priceCents === null) {
    if (sprint === 'marketing') {
      return { error: 'Marketing Strategy is internal/unconfirmed and requires a Marco-entered priceCents' };
    }
    priceCents = input.founding ? SPRINTS.discovery.foundingPriceCents! : SPRINTS[sprint].priceCents;
  }
  const isTest = input.test === true || opts.prospectTest === true;
  const dueDate = input.dueDate ?? sprintDueDate(sprint, input.startDate);
  const id = Number(q(
    `INSERT INTO job (client, prospect_key, proposal_id, sprint, price_cents, status,
       start_date, due_date, test, created_at, updated_at, phase, ga4_events, country, timezone, currency, language, phone_code, address_country, async_note)
     VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    client, prospectKey, input.proposalId, sprint, priceCents,
    input.startDate, dueDate, isTest ? 1 : 0, now, now, defaultPhase(sprint), JSON.stringify(defaultGa4Events()), country, timezone, currency, language, phoneCode, addressCountry, asyncNote,
  )[0].id);
  seedTasks(sprint, input.startDate).forEach((t, i) => {
    q(`INSERT INTO job_task (job_id, title, owner, status, due, note, sort, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, 'todo', ?, NULL, ?, ?, ?, NULL)`,
      id, t.title, t.owner, addDays(input.startDate, t.dueOffsetDays), i, now, now);
  });
  logEvent(q, id, prospectKey, 'job.created',
    `Job created for ${client}: ${JOB_SPRINT_NAMES[sprint]}, due ${dueDate}${isTest ? ' (sample)' : ''}`, actor, now);
  if (agreementOverridden && input.agreementOverride) {
    logEvent(q, id, prospectKey, 'agreement.override',
      `Job created without an accepted agreement for proposal #${input.proposalId} (Marco override)`,
      actor, now);
  }
  return { job: getJobFull(q, id)! };
}

export type LinkJobProspectResult =
  | { job: JobFull; alreadyLinked?: boolean }
  | { missing: true }
  | { error: string };

const PROSPECT_KEY_RE = /^prospect:[a-z0-9][a-z0-9-]{0,79}$/;

/** Link an unlinked standalone job to a prospect; inherits sample flag when the prospect is a sample. */
export function linkJobProspect(
  q: Q, jobId: number, prospectKey: string, now: number,
  opts: { prospectName?: string; prospectTest?: boolean; actor?: Owner } = {},
): LinkJobProspectResult {
  if (!PROSPECT_KEY_RE.test(prospectKey)) return { error: 'prospectKey must look like prospect:<id>' };
  const job = getJob(q, jobId);
  if (!job) return { missing: true };
  if (job.prospectKey === prospectKey) return { job: getJobFull(q, jobId)!, alreadyLinked: true };
  if (job.prospectKey && job.prospectKey !== prospectKey) {
    return { error: `job #${jobId} is already linked to ${job.prospectKey}` };
  }
  const markSample = opts.prospectTest === true && !job.test;
  q(`UPDATE job SET prospect_key = ?, test = CASE WHEN ? = 1 THEN 1 ELSE test END, updated_at = ? WHERE id = ?`,
    prospectKey, opts.prospectTest ? 1 : 0, now, jobId);
  logEvent(q, jobId, prospectKey, 'job.linked',
    `Linked to prospect ${opts.prospectName ?? prospectKey}${markSample ? ' (marked sample)' : ''}`,
    opts.actor ?? 'Marco', now);
  return { job: getJobFull(q, jobId)! };
}

// ---------- job status ----------

export interface SetJobStatusOptions { autoCompleteTasks?: boolean }
export type JobStatusResult =
  | { job: JobFull; autoCompletedTasks?: number }
  | { missing: true }
  | { error: string; openTasks?: { id: number; title: string; status: TaskStatus; owner: Owner }[] };

/**
 * Move a job along the model's transitions. Marking Delivered/Closed with open tasks
 * is blocked unless Marco explicitly opts into autoCompleteTasks (recorded as an event).
 * Landing on Delivered/Closed aligns phase to the sprint's final phase. Landing on
 * Delivered spawns the review/follow-up task due 7 days out, once.
 */
export function setJobStatus(
  q: Q, id: number, status: JobStatus, now: number, actor: Owner = 'Marco', opts: SetJobStatusOptions = {},
): JobStatusResult {
  const before = getJob(q, id);
  if (!before) return { missing: true };
  if (!canTransitionJob(before.status, status)) {
    return { error: `a ${before.status} job cannot become ${status}` };
  }
  let autoCompletedTasks = 0;
  if (status === 'Delivered' || status === 'Closed') {
    const open = openTasksForCompletion(listTasks(q, id), status);
    if (open.length > 0 && !opts.autoCompleteTasks) {
      return {
        error: `cannot mark ${status} with ${open.length} open ${open.length === 1 ? 'task' : 'tasks'}; complete them first or confirm auto-complete remaining`,
        openTasks: open.map((t) => ({ id: t.id, title: t.title, status: t.status, owner: t.owner })),
      };
    }
    if (open.length > 0 && opts.autoCompleteTasks) {
      for (const task of open) {
        q(`UPDATE job_task SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ? AND job_id = ?`,
          now, now, task.id, id);
      }
      autoCompletedTasks = open.length;
      const summary = open.slice(0, 5).map((t) => t.title).join('; ') + (open.length > 5 ? ` (+${open.length - 5} more)` : '');
      logEvent(q, id, before.prospectKey, 'tasks.autocompleted',
        `Auto-completed ${open.length} remaining ${open.length === 1 ? 'task' : 'tasks'} on marking ${status}: ${summary}`,
        actor, now);
    }
  }
  const endPhase = status === 'Delivered' || status === 'Closed' ? finalPhase(before.sprint) : before.phase;
  q(`UPDATE job SET status = ?, phase = ?, updated_at = ? WHERE id = ?`, status, endPhase, now, id);
  logEvent(q, id, before.prospectKey, 'job.status',
    `Job status: ${before.status} to ${status}`, actor, now);
  if (endPhase !== before.phase) {
    logEvent(q, id, before.prospectKey, 'job.phase',
      `Job phase: ${before.phase} to ${endPhase} (aligned with ${status})`, actor, now);
  }
  if (status === 'Delivered') {
    const have = q(`SELECT id FROM job_task WHERE job_id = ? AND title = ?`, id, FOLLOWUP_TASK_TITLE);
    if (!have.length) {
      const sort = Number(q(`SELECT COALESCE(MAX(sort), -1) + 1 AS next FROM job_task WHERE job_id = ?`, id)[0].next);
      const due = addDays(etToday(now), FOLLOWUP_DAYS);
      q(`INSERT INTO job_task (job_id, title, owner, status, due, note, sort, created_at, updated_at, completed_at)
         VALUES (?, ?, 'Marco', 'todo', ?, 'Auto-scheduled: +7 days after delivery', ?, ?, ?, NULL)`,
        id, FOLLOWUP_TASK_TITLE, due, sort, now, now);
      logEvent(q, id, before.prospectKey, 'task.created',
        `Follow-up task added: ${FOLLOWUP_TASK_TITLE} (due ${due})`, actor, now);
    }
  }
  return { job: getJobFull(q, id)!, ...(autoCompletedTasks ? { autoCompletedTasks } : {}) };
}

export function setJobPhase(q: Q, id: number, phase: string, now: number, actor: Owner = 'Marco'): JobStatusResult {
  const before = getJob(q, id);
  if (!before) return { missing: true };
  if (!isJobPhase(before.sprint, phase)) return { error: `phase must be one of the ${before.sprint} phases` };
  if (before.phase === phase) return { job: getJobFull(q, id)! };
  q(`UPDATE job SET phase = ?, updated_at = ? WHERE id = ?`, phase, now, id);
  logEvent(q, id, before.prospectKey, 'job.phase', `Job phase: ${before.phase} to ${phase}`, actor, now);
  return { job: getJobFull(q, id)! };
}
export function setJobGa4(q: Q, id: number, input: Ga4Input, now: number, actor: Owner = 'Marco'): JobStatusResult {
  const before = getJob(q, id);
  if (!before) return { missing: true };
  q(`UPDATE job SET ga4_measurement_id = ?, ga4_connected = ?, ga4_events = ?, updated_at = ? WHERE id = ?`,
    input.measurementId, input.connected ? 1 : 0, JSON.stringify(input.events), now, id);
  logEvent(q, id, before.prospectKey, 'job.ga4',
    `GA4 ${input.connected ? 'marked connected by Marco' : 'not connected'}${input.measurementId ? ` (${input.measurementId})` : ''}; events ${input.events.filter((e) => e.done).length}/3 verified`, actor, now);
  return { job: getJobFull(q, id)! };
}

// ---------- tasks ----------

export type TaskResult = { task: JobTask; job: JobFull } | { missing: true } | { error: string };

function getTask(q: Q, jobId: number, taskId: number): JobTask | null {
  const r = (q(`SELECT ${TASK_COLS} FROM job_task WHERE id = ? AND job_id = ?`, taskId, jobId) as unknown as TaskRow[])[0];
  return r ? toTask(r) : null;
}

export function addTask(
  q: Q, jobId: number, input: TaskInput, now: number, actor: Owner = 'Marco',
): TaskResult {
  const job = getJob(q, jobId);
  if (!job) return { missing: true };
  const sort = input.sort
    ?? Number(q(`SELECT COALESCE(MAX(sort), -1) + 1 AS next FROM job_task WHERE job_id = ?`, jobId)[0].next);
  const id = Number(q(
    `INSERT INTO job_task (job_id, title, owner, status, due, note, sort, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    jobId, input.title, input.owner, input.status, input.due, input.note, sort,
    now, now, input.status === 'done' ? now : null,
  )[0].id);
  logEvent(q, jobId, job.prospectKey, 'task.created', `Task added: ${input.title} (${input.owner})`, actor, now);
  return { task: getTask(q, jobId, id)!, job: getJobFull(q, jobId)! };
}

export interface TaskPatch {
  title?: string;
  owner?: Owner;
  status?: TaskStatus;
  due?: string | null;
  note?: string | null;
  sort?: number;
}

/** Patch one task. completedAt follows the status: set on done, cleared otherwise. */
export function updateTask(
  q: Q, jobId: number, taskId: number, patch: TaskPatch, now: number, actor: Owner = 'Marco',
): TaskResult {
  const job = getJob(q, jobId);
  const before = job ? getTask(q, jobId, taskId) : null;
  if (!job || !before) return { missing: true };
  const next: JobTask = {
    ...before,
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.owner !== undefined ? { owner: patch.owner } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.due !== undefined ? { due: patch.due } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
    ...(patch.sort !== undefined ? { sort: patch.sort } : {}),
  };
  next.completedAt = next.status === 'done' ? (before.status === 'done' ? before.completedAt ?? now : now) : null;
  q(`UPDATE job_task SET title = ?, owner = ?, status = ?, due = ?, note = ?, sort = ?,
       completed_at = ?, updated_at = ? WHERE id = ? AND job_id = ?`,
    next.title, next.owner, next.status, next.due, next.note, next.sort,
    next.completedAt, now, taskId, jobId);
  const changed = patch.status !== undefined && patch.status !== before.status
    ? `Task ${patch.status}: ${next.title}`
    : `Task updated: ${next.title}`;
  logEvent(q, jobId, job.prospectKey, 'task.updated', changed, actor, now);
  return { task: getTask(q, jobId, taskId)!, job: getJobFull(q, jobId)! };
}

export type AgentTaskAction = 'claim' | 'complete' | 'block';

/**
 * An agent working a task: claim (todo/blocked -> doing), complete (-> done) or
 * block (todo/doing -> blocked). The task's owner becomes Agent; a done task is
 * final for agents, and repeating the current state is a no-op success.
 */
export function agentTaskAction(
  q: Q, jobId: number, taskId: number, action: AgentTaskAction,
  note: string | null, now: number,
): TaskResult {
  const job = getJob(q, jobId);
  const before = job ? getTask(q, jobId, taskId) : null;
  if (!job || !before) return { missing: true };
  const target: TaskStatus = action === 'claim' ? 'doing' : action === 'complete' ? 'done' : 'blocked';
  if (before.status === 'done' && target !== 'done') {
    return { error: `task ${taskId} is done and cannot become ${target}` };
  }
  if (before.status === target && before.owner === 'Agent' && note === null) {
    return { task: before, job: getJobFull(q, jobId)! };
  }
  const patch: TaskPatch = { status: target, owner: 'Agent', ...(note !== null ? { note } : {}) };
  const r = updateTask(q, jobId, taskId, patch, now, 'Agent');
  if ('task' in r) {
    logEvent(q, jobId, job.prospectKey, `task.${action}`,
      `Agent ${action === 'claim' ? 'claimed' : action === 'complete' ? 'completed' : 'blocked'}: ${before.title}`,
      'Agent', now);
    return { task: r.task, job: getJobFull(q, jobId)! };
  }
  return r;
}

// ---------- deliverables ----------

export type DeliverableResult =
  | { deliverable: Deliverable; job: JobFull }
  | { missing: true }
  | { error: string };

/**
 * Add a deliverable to the vault. Always Draft, whoever adds it: Marco approves
 * before anything counts or goes to the client. Version defaults to the next one
 * for this type + title on the job.
 */
export function addDeliverable(
  q: Q, jobId: number, input: DeliverableInput, addedBy: Owner, now: number,
): DeliverableResult {
  const job = getJob(q, jobId);
  if (!job) return { missing: true };
  const version = input.version ?? Number(q(
    `SELECT COALESCE(MAX(version), 0) + 1 AS next FROM deliverable
     WHERE job_id = ? AND type = ? AND title = ?`, jobId, input.type, input.title,
  )[0].next);
  const id = Number(q(
    `INSERT INTO deliverable (job_id, type, title, url, content, version, added_by, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?) RETURNING id`,
    jobId, input.type, input.title, input.url, input.content, version, addedBy, now, now,
  )[0].id);
  logEvent(q, jobId, job.prospectKey, 'deliverable.added',
    `Deliverable added (${addedBy}, Draft): ${input.type} - ${input.title} v${version}`, addedBy, now);
  const deliverable = listDeliverables(q, jobId).find((d) => d.id === id)!;
  return { deliverable, job: getJobFull(q, jobId)! };
}

/** Draft -> Approved -> Delivered; Approved -> Draft requests changes. */
export function setDeliverableStatus(
  q: Q, jobId: number, deliverableId: number, status: DeliverableStatus,
  now: number, actor: Owner = 'Marco',
): DeliverableResult {
  const job = getJob(q, jobId);
  const before = job ? listDeliverables(q, jobId).find((d) => d.id === deliverableId) : undefined;
  if (!job || !before) return { missing: true };
  if (!canTransitionDeliverable(before.status, status)) {
    return { error: `a ${before.status} deliverable cannot become ${status}` };
  }
  q(`UPDATE deliverable SET status = ?, updated_at = ? WHERE id = ? AND job_id = ?`,
    status, now, deliverableId, jobId);
  logEvent(q, jobId, job.prospectKey, 'deliverable.status',
    `Deliverable ${before.status} to ${status}: ${before.type} - ${before.title} v${before.version}`,
    actor, now);
  const deliverable = listDeliverables(q, jobId).find((d) => d.id === deliverableId)!;
  return { deliverable, job: getJobFull(q, jobId)! };
}

// ---------- invoices ----------

export type JobInvoiceResult =
  | { invoice: Invoice; duplicate?: boolean; job: JobFull }
  | { missing: true }
  | { error: string; voidExists?: true };

/**
 * Create the job's deposit or final invoice (50/50 split, odd cent on final) as a
 * draft in the existing invoice store, due in 7 days per v5.4. One live invoice
 * per kind: a repeat returns the existing one (duplicate). If a void invoice exists
 * for this job+kind, it is suppressed unless Marco explicitly chooses Re-issue
 * (`reissue: true`); void invoice rows always stay in `invoice` (void-only by design).
 * Nothing is sent; Marco sends from invoicing.
 */
export function createJobInvoice(
  q: Q, jobId: number, kind: InvoiceKind, now: number, actor: Owner = 'Marco', reissue = false, asyncNoteOverride?: string | null,
): JobInvoiceResult {
  const job = getJob(q, jobId);
  if (!job) return { missing: true };
  const linked = (q(
    `SELECT invoice_id FROM job_invoice WHERE job_id = ? AND kind = ?`, jobId, kind,
  ) as { invoice_id: number }[])[0];
  let reissued = false;
  if (linked) {
    const existing = invoiceById(q, Number(linked.invoice_id));
    if (existing && !existing.deletedAt && existing.status !== 'void') {
      return { invoice: existing, duplicate: true, job: getJobFull(q, jobId)! };
    }
    if (existing && (existing.status === 'void' || existing.deletedAt) && !reissue) {
      return {
        error: `a ${existing.deletedAt ? 'deleted' : 'void'} ${kind} invoice (${existing.number}) already exists for this job; use Re-issue to create a replacement`,
        voidExists: true,
      };
    }
    reissued = !!existing && (existing.status === 'void' || !!existing.deletedAt);
    // Keep the tombstone/void link for audit under a retired kind; free the live kind slot.
    if (existing) q(`UPDATE job_invoice SET kind = ? WHERE job_id = ? AND kind = ?`, `retired:${existing.id}`, jobId, kind);
  }
  let effectiveAsyncNote = job.asyncNote ?? null;
  if (asyncNoteOverride !== undefined) {
    effectiveAsyncNote = asyncNoteOverride;
    q(`UPDATE job SET async_note = ?, updated_at = ? WHERE id = ?`, effectiveAsyncNote, now, jobId);
  }
  const split = splitCents(job.priceCents);
  const amountCents = kind === 'deposit' ? split.deposit : split.final;
  const sprintName = JOB_SPRINT_NAMES[job.sprint];
  const issuedDate = etToday(now);
  const created = createInvoice(q, {
    client: job.client,
    projectKey: null,
    projectTitle: `${sprintName} for ${job.client}`,
    description: kind === 'deposit'
      ? `${sprintName} deposit (50% upfront to reserve your sprint slot)`
      : `${sprintName} final payment (50% on delivery)`,
    amountCents,
    issuedDate,
    dueDate: addDays(issuedDate, 7),
    status: 'draft',
    paymentLink: null, lineItems: null,
    notes: `Job #${job.id} ${kind} invoice. Add a payment link in Invoicing when ready.`, currency:job.currency??'USD', country:job.country??null, timezone:job.timezone??'America/New_York', language:job.language??'en', phoneCode:job.phoneCode??null, addressCountry:job.addressCountry??null, asyncNote:effectiveAsyncNote, taxNote:null, paymentNote:null,
    clientId: null,
  }, now);
  if (!('invoice' in created)) return { error: 'invoice create conflicted; try again' };
  q(`INSERT INTO job_invoice (job_id, invoice_id, kind) VALUES (?, ?, ?)`,
    jobId, created.invoice.id, kind);
  logEvent(q, jobId, job.prospectKey, 'invoice.created',
    `${reissued ? 'Re-issued ' : ''}${kind === 'deposit' ? 'Deposit' : 'Final'} invoice drafted: ${created.invoice.number}`,
    actor, now);
  return { invoice: invoiceById(q, created.invoice.id)!, job: getJobFull(q, jobId)! };
}

// ---------- handoffs ----------

export type HandoffResult =
  | { handoff: Handoff; job: JobFull }
  | { missing: true }
  | { missingDeliverables: DeliverableType[]; openTasks?: string[] }
  | { error: string };

/**
 * Create a Draft handoff. Required deliverables still missing (Drafts never count)
 * or open sprint tasks refuse the create unless Marco overrides; either way the
 * missing list is recorded on the handoff. Empty summary/nextSteps get plain defaults.
 */
export function createHandoff(
  q: Q, jobId: number, input: HandoffInput, now: number, actor: Owner = 'Marco',
): HandoffResult {
  const job = getJob(q, jobId);
  if (!job) return { missing: true };
  const tasks = listTasks(q, jobId);
  const missing = missingDeliverables(job.sprint, listDeliverables(q, jobId));
  const openTasks = openTasksForCompletion(tasks, 'Delivered');
  if ((missing.length || openTasks.length) && !input.override) {
    return {
      missingDeliverables: missing,
      ...(openTasks.length ? { openTasks: openTasks.map((t) => t.title) } : {}),
    };
  }
  const sprintName = JOB_SPRINT_NAMES[job.sprint];
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const summary = input.summary
    || (openTasks.length
      ? `Handoff draft for ${job.client}: ${sprintName} (${doneCount}/${tasks.length} checklist tasks completed; ${openTasks.length} still open).`
      : `Handoff for ${job.client}: the ${sprintName} is wrapped up. Everything delivered is listed below with links and versions.`);
  const nextSteps = input.nextSteps
    || 'Review the deliverables below and reply with any questions. If anything delivered looks broken, tell me within 14 days of handoff and I will fix it.';
  const id = Number(q(
    `INSERT INTO handoff (job_id, status, summary, next_steps, missing, override, created_at, updated_at)
     VALUES (?, 'Draft', ?, ?, ?, ?, ?, ?) RETURNING id`,
    jobId, summary, nextSteps, JSON.stringify(missing), input.override ? 1 : 0, now, now,
  )[0].id);
  const overrideNotes = [
    missing.length ? `missing deliverables: ${missing.join(', ')}` : '',
    openTasks.length ? `${openTasks.length} open ${openTasks.length === 1 ? 'task' : 'tasks'}` : '',
  ].filter(Boolean).join('; ');
  logEvent(q, jobId, job.prospectKey, 'handoff.created',
    `Handoff drafted${overrideNotes ? ` with override (${overrideNotes})` : ''}`,
    actor, now);
  return { handoff: getHandoff(q, id)!, job: getJobFull(q, jobId)! };
}

export type SetHandoffStatusResult =
  | { handoff: Handoff; job: JobFull }
  | { missing: true }
  | { error: string };

/** Draft -> Approved -> Sent; Approved -> Draft for edits. Sent is final. */
export function setHandoffStatus(
  q: Q, handoffId: number, status: HandoffStatus, now: number, actor: Owner = 'Marco',
): SetHandoffStatusResult {
  const before = getHandoff(q, handoffId);
  if (!before) return { missing: true };
  if (!canTransitionHandoff(before.status, status)) {
    return { error: `a ${before.status} handoff cannot become ${status}` };
  }
  const job = getJob(q, before.jobId);
  q(`UPDATE handoff SET status = ?, updated_at = ? WHERE id = ?`, status, now, handoffId);
  logEvent(q, before.jobId, job?.prospectKey ?? null, 'handoff.status',
    `Handoff ${before.status} to ${status}`, actor, now);
  return { handoff: getHandoff(q, handoffId)!, job: getJobFull(q, before.jobId)! };
}

// ---------- 3.4: cascade deletes (invoices always stay, void-only by design) ----------

export interface JobDeleteCounts { tasks: number; deliverables: number; handoffs: number; events: number; invoicesKept: number }
export type DeleteJobResult = { deleted: true; client: string; counts: JobDeleteCounts } | { missing: true };

/**
 * Permanently delete a job and its child tasks, deliverables, handoffs, and events.
 * Unlinks job_invoice rows while keeping every invoice record untouched (void-only by design).
 */
export function deleteJobCascade(q: Q, jobId: number): DeleteJobResult {
  const job = getJob(q, jobId);
  if (!job) return { missing: true };
  const count = (sql: string) => Number(q(sql, jobId)[0]?.n ?? 0);
  const counts: JobDeleteCounts = {
    tasks: count(`SELECT COUNT(*) AS n FROM job_task WHERE job_id = ?`),
    deliverables: count(`SELECT COUNT(*) AS n FROM deliverable WHERE job_id = ?`),
    handoffs: count(`SELECT COUNT(*) AS n FROM handoff WHERE job_id = ?`),
    events: count(`SELECT COUNT(*) AS n FROM client_event WHERE job_id = ?`),
    invoicesKept: count(`SELECT COUNT(*) AS n FROM job_invoice WHERE job_id = ?`),
  };
  q(`DELETE FROM job_task WHERE job_id = ?`, jobId);
  q(`DELETE FROM deliverable WHERE job_id = ?`, jobId);
  q(`DELETE FROM handoff WHERE job_id = ?`, jobId);
  q(`DELETE FROM client_event WHERE job_id = ?`, jobId);
  q(`DELETE FROM job_invoice WHERE job_id = ?`, jobId);
  q(`DELETE FROM job WHERE id = ?`, jobId);
  return { deleted: true, client: job.client, counts };
}

export interface ProspectCascadeCounts {
  proposals: number; agreements: number; jobs: number;
  tasks: number; deliverables: number; handoffs: number; invoicesKept: number;
}

/**
 * Cascade-delete every child record owned by a prospect: proposals (including sent),
 * agreements, jobs (and their tasks, deliverables, handoffs, events). Invoices stay
 * untouched (void-only by design); only job_invoice links are cleared.
 */
export function deleteProspectCascade(q: Q, prospectKey: string): ProspectCascadeCounts {
  const propIds = (q(`SELECT id FROM proposal_draft WHERE prospect_key = ?`, prospectKey) as { id: number }[])
    .map((r) => Number(r.id));
  const jobIdSet = new Set<number>(
    (q(`SELECT id FROM job WHERE prospect_key = ?`, prospectKey) as { id: number }[]).map((r) => Number(r.id)),
  );
  for (const pid of propIds) {
    for (const r of q(`SELECT id FROM job WHERE proposal_id = ?`, pid) as { id: number }[]) {
      jobIdSet.add(Number(r.id));
    }
  }
  const counts: ProspectCascadeCounts = {
    proposals: propIds.length, agreements: 0, jobs: 0, tasks: 0, deliverables: 0, handoffs: 0, invoicesKept: 0,
  };
  for (const jid of jobIdSet) {
    const r = deleteJobCascade(q, jid);
    if ('deleted' in r) {
      counts.jobs++;
      counts.tasks += r.counts.tasks;
      counts.deliverables += r.counts.deliverables;
      counts.handoffs += r.counts.handoffs;
      counts.invoicesKept += r.counts.invoicesKept;
    }
  }
  const agrIdSet = new Set<number>(
    (q(`SELECT id FROM agreement WHERE prospect_key = ?`, prospectKey) as { id: number }[]).map((r) => Number(r.id)),
  );
  for (const pid of propIds) {
    for (const r of q(`SELECT id FROM agreement WHERE proposal_id = ?`, pid) as { id: number }[]) {
      agrIdSet.add(Number(r.id));
    }
  }
  counts.agreements = agrIdSet.size;
  for (const aid of agrIdSet) q(`DELETE FROM agreement WHERE id = ?`, aid);
  for (const pid of propIds) q(`DELETE FROM proposal_draft WHERE id = ?`, pid);
  q(`DELETE FROM client_event WHERE prospect_key = ?`, prospectKey);
  return counts;
}
