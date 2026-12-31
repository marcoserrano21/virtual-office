import { DurableObject } from 'cloudflare:workers';
import { APP_VERSION, SCHEMA_VERSION } from '../src/version';
import { TEAM, ACTIVE_TEAM, ACTIVE_BOT_IDS, ROSTER, type BotState } from '../src/team';
import { etMidnight } from '../src/time';
import { isQuotaErrorText } from '../src/autosync';
import { classify, waitingQueue, agoLabel, type Queued } from '../src/freshness';
import { parseWith, formatWith, type With } from '../src/with';
import { take, type Counter, type RateResult, type Rule } from './rate-limit';
import { nextSince, rowSince, feedOf } from './feed';
import type { Env } from './env';
import { FOLLOWUP_DEFAULT, type FollowupRule, type Tap, type TapInput, type TapsOlder } from '../src/dashboard-taps';
import { byClientId, deleteTapRow, ensureTapSchema, insertTap, readListed, readOlder, undoTapRow, type Q } from './tap-store';
import { ensureBoardSchema, readCards, cardByClientId, inputSig, insertCard, undoCard as undoCardRow, autoAdvanceProspect, isDeleted, readDeleted, deleteItem, openAsks, askById, upsertAsk, decideAsk, closeAsks, type SyncAsk } from './card-store';
import { ensureManualSchema, readManual, manualByClientId, insertManual, deleteManual, type ManualProspect } from './manual-store';
import { manualToProspect, normalizeName, prospectSig, slugOf, type ProspectInput } from '../src/manual-prospect';
import { applyCards, cardState, fileFields, resolveFields, rowOf, type CardInput, type CardOp, type Fields } from '../src/board';
import { countsKey, countsOf, guardTrips, type Counts, type Trip } from '../src/sync-guard';
import { ensureNoteSchema, notesMap, upsertNote, deleteNote } from './note-store';
import { ensureResearchSchema, enqueueResearch, readResearchQueue, claimResearch, completeResearch, failResearch, getResearchJob, latestResearchByKeys, deleteResearchForItem } from './research-store';
import type { NoteInput } from '../src/item-note';
import type { ResearchBody } from '../src/research';
import { ensureProposalSchema, createProposalDraft as storeProposal, listAllProposals, getProposalDraft, setProposalStatus, deleteProposalDraft } from './proposal-store';
import { renderProposalHtml, type ProposalInput, type ProposalStatus } from '../src/proposal';
import { ensureAgreementSchema, listAgreements, createAgreementForProposal, setAgreementStatus } from './agreement-store';
import type { AgreementStatusInput } from '../src/agreement';
import { ensureInvoiceSchema, invoicingPayload, createInvoice, updateInvoice, deleteInvoice, changeInvoiceStatus, invoiceCsv, readInvoices, invoiceById } from './invoice-store';
import { placeholderBlockFields } from '../src/placeholder-lint';
import { ensureOpsSchema, readOps, applyOpsAction, recordSend, recordHeartbeat, automationTick, ackAutomationAlert, recordBackup } from './ops-store';
import { ensureActivitySchema, readActivity, createActivity, updateActivity, deleteActivity } from './activity-store';
import {
  ensureCrmSchema, ensureSignalSchema, crmStorageMode, readCrmState, backfillCrm, crmHealth,
  applyStripeWebhook, issuePortalAccess, revokePortalAccess, listPortalAccess, portalSummary,
  listSignalMessages, postSignalMessage, markSignalRead, setSignalPin, getSignalAttachment, signalCounts, crmCounts,
  type SignalAttachmentIn,
} from './crm-store';
import {
  ensureApplicationsSchema, insertApplication, listApplications, updateApplicationReview, applicationsCounts,
  type IntakeResult,
} from './applications-store';
import { ensureLaneSchema, readLaneFeed, upsertLane } from './lane-store';
import type { LaneFeedInput } from '../src/lane-feed';
import type { ApplicationIntakeInput, ApplicationRecord, ApplicationStatus } from '../src/applications';
import type { StripeEvent } from '../src/crm';
import type { MemberId } from '../src/signal-room';
import { sha256Hex } from './crypto';
import type { ActivityInput } from '../src/activity-log';
import type { OpsAction, SendInput, RunnerStatus } from '../src/ops';
import { readyFromJobs, readyFromProjects, voidedReadyFromJobs, unifyReady, type InvoiceInput, type InvoiceEditInput, type StatusInput } from '../src/invoicing-model';
import { GOAL_DEFAULT, upgradeStored, type DashboardResponse, type DashboardSnapshot, type Goal, type GoalChange, type ItemBody, type ItemResponse } from '../src/dashboard-model';
import {
  ensureJobSchema, listJobs, listApprovalInvoices, createJob, linkJobProspect, setJobStatus, setJobPhase, setJobGa4, addTask,
  updateTask, agentTaskAction, addDeliverable, setDeliverableStatus, createJobInvoice,
  createHandoff, setHandoffStatus, getHandoff, getJobFull, getJob, logEvent,
  deleteJobCascade, deleteProspectCascade, type TaskPatch, type AgentTaskAction, type ProspectCascadeCounts, type DeleteJobResult, type SetJobStatusOptions,
} from './job-store';
import {
  parseTaskInput, renderHandoffHtml, type DeliverableInput, type DeliverableStatus,
  type Ga4Input, type HandoffInput, type HandoffStatus, type InvoiceKind, type JobInput, type JobStatus,
} from '../src/job';

// Read-side operational view only. Scenery rows stay stored; active history retention is unchanged.
const ACTIVE_IDS = [...ACTIVE_BOT_IDS];
const OPERATIONAL = `bot_id IN (${ACTIVE_IDS.map(() => '?').join(', ')})`;

export interface UsageReading {
  percentLeft: number;
  resetsAt: number;
  readAt: number;
  receivedAt: number;
}

export interface BotSnapshot {
  botId: string;
  state: BotState;
  line: string;
  updatedAt: number | null;
  stale: boolean;
  /** Phase 1: when the current state began (kept across pushes of the same state), or null */
  since: number | null;
  /** 1.5.0: who the bot named in its latest push (a meeting, a handoff or blockedOn), or null */
  with: With | null;
}

/** Phase 1: GET /api/waiting. Bots waiting on Marco, oldest first. */
export interface WaitingList {
  now: number;
  waiting: (Queued & { name: string; line: string })[];
}

/** One real status change, as the bot pushed it. */
export interface HistoryEvent {
  botId: string;
  state: BotState;
  from: BotState | null;
  line: string;
  at: number;
}

/** Today in ET, from the history table only. Lists hold bot ids, oldest first. */
export interface TodaySummary {
  since: number;
  done: string[];
  waiting: string[];
  error: string[];
}

export interface OfficeSnapshot {
  now: number;
  bots: BotSnapshot[];
  history: HistoryEvent[];
  today: TodaySummary;
  /** When the history log started. Changes before this were never recorded. */
  historySince: number | null;
  usage: UsageReading | null;
  founding: { total: number; claimed: number; open: number; label: string };
  feed: {
    /** Phase 1: last status push from a bot. Usage pushes and the cron heartbeat don't count. */
    lastPush: number | null;
    /** last usage push (shown nowhere yet, kept apart so it can't fake a live feed) */
    lastUsagePush: number | null;
    lastHeartbeat: number | null;
    watchingSince: number;
    silentForMs: number;
    healthy: boolean;
  };
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;
const FEED_ITEMS = 10;
const HISTORY_KEEP_MS = 8 * 24 * 60 * 60 * 1000;
const HISTORY_KEEP_ROWS = 3000;
/** 2.1: the page and the reminder read the newest taps, undone ones included (the drawer lists them). */

/**
 * One Durable Object (SQLite-backed) holds the whole office:
 * latest status per bot, the usage reading, feed health and login throttling.
 */
export class OfficeState extends DurableObject<Env> {
  private sql: SqlStorage;
  private envRef: Env;
  /** 3.4.15: last migration failure, surfaced by health() instead of bricking the office. */
  private migrationError: string | null = null;
  /** 3.4.16: last meta read/write failure, so a quota error can stop migration retries. */
  private metaError: string | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.envRef = env;
    // 3.4.15: the constructor NEVER throws. 3.4.14 still rethrew when the meta
    // table itself was unreadable (its core check queried meta), so every
    // authenticated route kept returning the controlled 500 after deploy.
    // Migration failure is recorded for health(); reads/writes fail safe in
    // getMeta/setMeta. Schema version is stamped even on partial migration
    // so a failing migrate is not retried on every instantiation.
    let version: string | null = null;
    try { version = this.getMeta('schemaVersion'); } catch { version = null; }
    // Quota exhausted: migration DDL would only fail the same way on every
    // instantiation and keep burning attempts until reset. Skip it entirely;
    // the first post-reset instantiation migrates normally.
    if (version !== SCHEMA_VERSION && isQuotaErrorText(this.metaError)) {
      this.migrationError = this.metaError;
    } else if (version !== SCHEMA_VERSION) {
      try {
        this.migrate();
      } catch (err) {
        this.migrationError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        console.error('virtual-office migration failed, serving existing state', this.migrationError);
      }
      try { this.setMeta('schemaVersion', SCHEMA_VERSION); } catch { /* meta unwritable; health() reports it */ }
    }
  }

  /** 3.4.15: unauthenticated-safe storage probe (no record data, no secrets).
   * Lets Marco/Iggy see WHY the office is degraded without Worker log access. */
  async health(): Promise<Record<string, unknown>> {
    const probe = (label: string, fn: () => unknown) => {
      try { return { [label]: fn() }; } catch (err) { return { [label]: `error: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}` }; }
    };
    return {
      ok: true,
      quotaExceeded: isQuotaErrorText(this.migrationError) || isQuotaErrorText(this.metaError),
      migrationError: this.migrationError,
      ...probe('schemaVersion', () => this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = 'schemaVersion'`).toArray()[0]?.value ?? null),
      ...probe('sessionVersion', () => this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = 'sessionVersion'`).toArray()[0]?.value ?? null),
      ...probe('dashboardRevision', () => this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = 'dashboardRevision'`).toArray()[0]?.value ?? null),
      ...probe('tables', () => this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'`).one().n),
      ...probe('triggers', () => this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger'`).one().n),
      ...probe('metaRows', () => this.sql.exec<{ n: number }>(`SELECT COUNT(value) AS n FROM meta`).one().n),
      ...probe('statusRows', () => this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM status`).one().n),
      automation: readOps(this.q, Date.now()).automation,
      ...probe('crmCounts', () => crmCounts(this.q)),
      ...probe('signalCounts', () => signalCounts(this.q)),
      ...probe('applicationsCounts', () => applicationsCounts(this.q)),
      ...probe('runnerLastHeartbeatAt', () => readOps(this.q, Date.now()).runner?.lastRunAt ?? null),
      // App release truth (src/version.ts); schemaVersion above is the
      // separate DB schema stamp and only moves on real schema changes.
      version: APP_VERSION,
      appVersion: APP_VERSION,
    };
  }

  private migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS status (
      bot_id TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      line TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`);
    // Every real state change, newest last. Feeds the activity panel and the daily summary.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bot_id TEXT NOT NULL,
      state TEXT NOT NULL,
      from_state TEXT,
      line TEXT NOT NULL,
      at INTEGER NOT NULL
    )`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS history_at ON history (at)`);
    // 1.5.0: the optional `with` field, stored already parsed (mode:id,id), never free text.
    if (!this.hasColumn('status', 'with_')) this.sql.exec(`ALTER TABLE status ADD COLUMN with_ TEXT`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS login_fail (ip TEXT NOT NULL, at INTEGER NOT NULL)`);
    // Phase 1: when the current state began. For rows from before this column, the start is
    // the bot's newest history row, if it is for the state the bot is in now. History only
    // gets a row on a change of state (since 1.2.0), never on a keepalive, so that row is
    // exactly where the current unbroken run began. If the newest row is for some other
    // state, or was pruned, or is somehow after the last update, fall back to updated_at.
    // (rowSince still falls back to updated_at if one is ever null.)
    if (!this.hasColumn('status', 'since_')) {
      this.sql.exec(`ALTER TABLE status ADD COLUMN since_ INTEGER`);
      this.sql.exec(`UPDATE status SET since_ = COALESCE((
          SELECT h.at FROM history h
          WHERE h.bot_id = status.bot_id AND h.state = status.state AND h.at <= status.updated_at
            AND NOT EXISTS (SELECT 1 FROM history h2 WHERE h2.bot_id = h.bot_id AND h2.id > h.id)
        ), updated_at)
        WHERE since_ IS NULL`);
    }
    // 1.8.0: the dashboard snapshot (one row, replaced by every sync). Already validated and
    // cleaned by the Worker (src/dashboard-model.ts) before it gets here.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS dashboard (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL, received_at INTEGER NOT NULL)`);
    // 2.0: detail bodies for dashboard rows, replaced by every sync, served one at a time.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS dashboard_body (key TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT, text TEXT NOT NULL, links TEXT NOT NULL)`);
    // 2.0: every change to the revenue goal, with when it happened.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS goal_log (id INTEGER PRIMARY KEY AUTOINCREMENT, amount INTEGER NOT NULL, date TEXT NOT NULL, at INTEGER NOT NULL)`);
    // 2.1: one-tap logging. Append only: every tap Marco makes on the Dashboard, with when.
    // Undo sets undone_at; nothing is deleted. A sync never touches this table.
    // Additive columns (title, client_id) and indexes live in worker/tap-store.ts.
    ensureTapSchema(this.q);
    // 2.2: card_log, card_deleted, vitals, sync_ask (worker/card-store.ts). Additive only.
    ensureBoardSchema(this.q);
    // 3.0.2: prospects Marco adds himself. Additive; a sync never touches this table.
    ensureManualSchema(this.q);
    ensureNoteSchema(this.q); ensureResearchSchema(this.q); ensureInvoiceSchema(this.q); ensureProposalSchema(this.q);
    // 3.1 preview: jobs (sold sprints), tasks, deliverable vault, handoffs, client events.
    ensureJobSchema(this.q); ensureAgreementSchema(this.q); ensureOpsSchema(this.q); ensureActivitySchema(this.q);
    // 3.9.1 activation: CRM aggregates + Signal Room tables, additive only.
    ensureCrmSchema(this.q); ensureSignalSchema(this.q);
    // 3.10.2: Applications intake queue table, additive only.
    ensureApplicationsSchema(this.q);
    // Live Ops lane feed: one row per lane, additive only.
    ensureLaneSchema(this.q);
    // 2.1: every change to the follow-up rule (business days after Sent). The newest row is the rule.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS followup_rule (id INTEGER PRIMARY KEY AUTOINCREMENT, days INTEGER NOT NULL, at INTEGER NOT NULL)`);
    // 2.0: one-time recovery codes that were already used (hashes only, never the codes).
    this.sql.exec(`CREATE TABLE IF NOT EXISTS recovery_used (hash TEXT PRIMARY KEY, at INTEGER NOT NULL)`);
    // Phase 1: push rate limit counters, one row per key per one-minute window.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rate (key TEXT NOT NULL, win INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (key, win))`);
    this.ensureRevisionTriggers();
    // watchingSince: when this office first came online. Used as the feed
    // baseline so a brand new office is not flagged as silent.
    this.sql.exec(`INSERT OR IGNORE INTO meta (key, value) VALUES ('watchingSince', ?)`, String(Date.now()));
    this.sql.exec(`INSERT OR IGNORE INTO meta (key, value) VALUES ('historySince', ?)`, String(Date.now()));
  }

  /** Phase 1: checked with PRAGMA table_info before an ALTER, rather than a swallowed error. */
  private hasColumn(table: 'status', column: string): boolean {
    return this.sql.exec<{ name: string }>(`PRAGMA table_info(${table})`).toArray().some((r) => r.name === column);
  }

  /** 3.4.13 Error 1101 fix: cheap auto-sync revision. Triggers bump one counter on any
   * dashboard-relevant write, so /api/dashboard/revision never builds/stringifies the
   * full dashboard payload (3.4.12 did, every 30s per tab, saturating this single DO). */
  private ensureRevisionTriggers() {
    const tables = ['status','history','dashboard','dashboard_body','goal_log','tap_log','card_log','card_deleted','sync_ask','manual_prospect','item_note','research_job','invoice','job_invoice','invoice_audit','proposal_draft','agreement','ops_kv','message_send','activity_log','activity_audit','job','job_task','deliverable','handoff','client_event','followup_rule','lane_ops'];
    const existing = new Set(this.sql.exec<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'trigger'`).toArray().map((r) => r.name));
    const present = new Set(this.sql.exec<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`).toArray().map((r) => r.name));
    for (const t of tables) {
      if (!present.has(t)) continue;
      for (const op of ['INSERT','UPDATE','DELETE']) {
        const name = `rev_${t}_${op.toLowerCase()}`;
        if (existing.has(name)) continue;
        this.sql.exec(`CREATE TRIGGER ${name} AFTER ${op} ON ${t} BEGIN
          INSERT INTO meta (key, value) VALUES ('dashboardRevision', '1')
          ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT);
        END`);
      }
    }
  }
  private revision(): string { return `r${this.getMeta('dashboardRevision') ?? '0'}`; }

  /** 3.4.15: meta reads fail safe to null. A broken meta table must degrade
   * freshness/session-version reads, never brick every authenticated route. */
  private getMeta(key: string): string | null {
    try {
      const rows = this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, key).toArray();
      return rows.length ? rows[0].value : null;
    } catch (err) {
      this.metaError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      if (!isQuotaErrorText(this.metaError)) console.error('virtual-office getMeta failed', key, this.metaError);
      return null;
    }
  }

  private setMeta(key: string, value: string) {
    try {
      this.sql.exec(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
    } catch (err) {
      this.metaError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      if (!isQuotaErrorText(this.metaError)) console.error('virtual-office setMeta failed', key, this.metaError);
    }
  }

  /** Phase 1: count one push against the rules, or say when to retry. Old windows are dropped. */
  private rate(rules: Rule[], now: number): RateResult {
    const sql = this.sql;
    sql.exec(`DELETE FROM rate WHERE win < ?`, now - 10 * 60 * 1000);
    const c: Counter = {
      get: (key, win) => sql.exec<{ n: number }>(`SELECT n FROM rate WHERE key = ? AND win = ?`, key, win).toArray()[0]?.n ?? 0,
      bump: (key, win) => { sql.exec(`INSERT INTO rate (key, win, n) VALUES (?, ?, 1) ON CONFLICT(key, win) DO UPDATE SET n = n + 1`, key, win); },
    };
    return take(c, rules, now);
  }

  /** Phase 1: rate check and write in one call, so a push costs one Durable Object request. */
  async pushStatus(rules: Rule[], botId: string, state: BotState, line: string, now: number, w: With | null = null): Promise<RateResult> {
    const r = this.rate(rules, now);
    if (r.ok) await this.setStatus(botId, state, line, now, w);
    return r;
  }

  async pushUsage(rules: Rule[], reading: Omit<UsageReading, 'receivedAt'>, now: number): Promise<RateResult> {
    const r = this.rate(rules, now);
    if (r.ok) await this.setUsage(reading, now);
    return r;
  }

  /** 1.8.0: rate check, then replace the dashboard snapshot. One Durable Object request. */
  /**
   * 1.8.0: rate check, then replace the dashboard snapshot. 2.0: the detail bodies are replaced
   * in the same call (all old bodies go, so a file removed on the box disappears here too).
   * The storage API runs the writes of one call atomically.
   */
  async pushDashboard(rules: Rule[], snap: DashboardSnapshot, now: number, bodies: ItemBody[] = [], hash: string | null = null, confirm: string | null = null): Promise<RateResult & { trips?: Trip[]; trip?: SyncAsk }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    // 2.2: the drop guard. A post that loses data (see src/sync-guard.ts) is refused with 409 unless
    // Marco confirmed that exact drop in Needs you AND the post names the same counts. Every refusal
    // is logged as a trip, which shows in Needs you.
    const prev = this.storedSnapshot();
    const next = countsOf(snap);
    const trips = guardTrips(prev ? countsOf(prev) : null, next);
    if (trips.length) {
      const ok = openAsks(this.q).some((a) => a.kind === 'trip' && a.decision === 'ok' && countsKey(a.counts) === countsKey(next));
      if (!ok || confirm !== countsKey(next)) return { ...r, trips, trip: upsertAsk(this.q, 'trip', null, next, countsOf(prev!), now) };
    }
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`INSERT INTO dashboard (id, body, received_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, received_at = excluded.received_at`, JSON.stringify(snap), now);
      const keep = this.sql.exec<{key:string;title:string;source:string|null;text:string;links:string}>(`SELECT key,title,source,text,links FROM dashboard_body WHERE source = 'Agent research'`).toArray();
      this.sql.exec(`DELETE FROM dashboard_body`);
      for (const b of bodies) this.sql.exec(`INSERT INTO dashboard_body (key, title, source, text, links) VALUES (?, ?, ?, ?, ?)`, b.key, b.title, b.source, b.text, JSON.stringify(b.links));
      for (const b of keep) if (!bodies.some((x)=>x.key===b.key)) this.sql.exec(`INSERT INTO dashboard_body (key, title, source, text, links) VALUES (?, ?, ?, ?, ?)`, b.key, b.title, b.source, b.text, b.links);
      if (hash) this.setMeta('syncHash', hash);
      this.setMeta('syncPostAt', String(now)); this.setMeta('syncExternalAt', String(now));
      closeAsks(this.q, now);
    });
    await this.dualWriteCrm(now);
    return r;
  }

  /** 2.2: the stored snapshot, parsed, or null. */
  private storedSnapshot(): DashboardSnapshot | null {
    const row = this.sql.exec<{ body: string }>(`SELECT body FROM dashboard WHERE id = 1`).toArray()[0];
    if (!row) return null;
    try { return upgradeStored(JSON.parse(row.body) as DashboardSnapshot); } catch { return null; }
  }
  /** 2.2: the snapshot without permanently deleted items, plus the deleted keys a sync still lists. */
  private liveSnapshot(s: DashboardSnapshot): { snapshot: DashboardSnapshot; stillInFiles: { key: string; title: string; at: number }[] } {
    const del = readDeleted(this.q);
    if (!del.length) return { snapshot: s, stillInFiles: [] };
    const gone = new Set(del.map((d) => d.key));
    const has = new Set([...s.prospects.map((p) => `prospect:${p.id}`), ...s.projects.map((p) => `project:${p.id}`), ...s.communications.map((c) => `comm:${c.id}`)]);
    return {
      snapshot: { ...s, prospects: s.prospects.filter((p) => !gone.has(`prospect:${p.id}`)), projects: s.projects.filter((p) => !gone.has(`project:${p.id}`)), communications: s.communications.filter((c) => !gone.has(`comm:${c.id}`)) },
      stillInFiles: del.filter((d) => has.has(d.key)),
    };
  }

  /** 3.0.2: synced snapshot plus Marco's manual prospects. Synced id wins a collision. */
  private mergedSnapshot(stored: DashboardSnapshot | null): DashboardSnapshot | null {
    const manual = readManual(this.q).map(manualToProspect);
    if (!stored) {
      if (!manual.length) return null;
      return { version: 2, generatedAt: 0, example: false, scorecards: [], prospects: manual, communications: [], projects: [], shelf: [] } as DashboardSnapshot;
    }
    if (!manual.length) return stored;
    const ids = new Set(stored.prospects.map((x) => x.id));
    return { ...stored, prospects: [...stored.prospects, ...manual.filter((m) => !ids.has(m.id))] };
  }

  /** 3.0.2: add a prospect Marco found himself. Duplicate name needs his confirm. */
  async addProspect(rules: Rule[], input: ProspectInput, now: number): Promise<RateResult & { prospect?: ManualProspect; duplicate?: boolean; conflict?: boolean; duplicateName?: string }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    if (input.clientId) {
      const prev = manualByClientId(this.q, input.clientId);
      if (prev) return prev.input === prospectSig(input) ? { ...r, prospect: prev.prospect, duplicate: true } : { ...r, conflict: true };
    }
    const merged = this.mergedSnapshot(this.storedSnapshot());
    const existing = merged?.prospects ?? [];
    const dupe = existing.find((x) => normalizeName(x.name) === normalizeName(input.name) && !isDeleted(this.q, `prospect:${x.id}`));
    if (dupe && !input.allowDuplicate) return { ...r, duplicateName: dupe.name };
    const taken = new Set([...existing.map((x) => x.id), ...readDeleted(this.q).filter((d) => d.key.startsWith('prospect:')).map((d) => d.key.slice(9))]);
    const base = slugOf(input.name);
    let id = base, n = 2;
    while (taken.has(id)) id = `${base}-${n++}`;
    const prospect = insertManual(this.q, { id, name: input.name, area: input.area, status: input.status, confidence: input.confidence, note: input.note, found: input.found, test: input.test, website: input.website, contact: input.contact, nextStep: input.nextStep, nextStepDue: input.nextStepDue, country:input.country, timezone:input.timezone, currency:input.currency, language:input.language, phoneCode:input.phoneCode, addressCountry:input.addressCountry, asyncNote:input.asyncNote }, input.clientId, prospectSig(input), now);
    enqueueResearch(this.q, `prospect:${id}`, input.name, now);
    await this.dualWriteCrm(now);
    return { ...r, prospect };
  }

  /** 3.4.7: Sync today. Rebuilds the dashboard snapshot from records already in
   * Virtual Office (manual prospects merged over the last imported briefs) and
   * stamps a fresh sync time. Detail bodies are preserved. External brief
   * import time stays separate (syncExternalAt) so freshness is never faked. */
  async syncToday(rules: Rule[], now: number): Promise<RateResult & { syncedAt?: number; counts?: Counts; externalAt?: number | null }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    const merged = this.mergedSnapshot(this.storedSnapshot());
    const snap: DashboardSnapshot = merged
      ? { ...merged, generatedAt: now }
      : { version: 2 as DashboardSnapshot['version'], generatedAt: now, example: false, scorecards: [], prospects: [], communications: [], projects: [], shelf: [] };
    const live = this.liveSnapshot(snap).snapshot;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`INSERT INTO dashboard (id, body, received_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, received_at = excluded.received_at`, JSON.stringify(live), now);
      this.setMeta('syncTodayAt', String(now));
      this.setMeta('syncPostAt', String(now));
      this.setMeta('syncCheckAt', String(now));
    });
    return { ...r, syncedAt: now, counts: countsOf(live), externalAt: numOrNull(this.getMeta('syncExternalAt')) };
  }

  /**
   * 2.2: POST /api/dashboard/check (the sync script, shared token). Records the check time; when the
   * hash differs from the last post, opens (or returns) the one "data changed, OK to sync?" ask.
   */
  async syncCheck(rules: Rule[], hash: string, counts: Counts, now: number): Promise<RateResult & { changed?: boolean; ask?: SyncAsk; trips?: Trip[]; tripOk?: boolean }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    this.setMeta('syncCheckAt', String(now));
    if (this.getMeta('syncHash') === hash) return { ...r, changed: false };
    const prevSnap = this.storedSnapshot();
    const prev = prevSnap ? countsOf(prevSnap) : null;
    const trips = guardTrips(prev, counts);
    const ask = upsertAsk(this.q, 'ask', hash, counts, prev, now);
    const tripOk = openAsks(this.q).some((a) => a.kind === 'trip' && a.decision === 'ok' && countsKey(a.counts) === countsKey(counts));
    return { ...r, changed: true, ask, trips, tripOk };
  }
  /** 2.2: Marco's answer to a sync ask or a guard trip, from Needs you. */
  async decideSync(rules: Rule[], id: number, decision: 'ok' | 'no', now: number): Promise<RateResult & { ask?: SyncAsk | null }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    return { ...r, ask: decideAsk(this.q, id, decision, now) };
  }

  /** 1.8.0: the latest dashboard snapshot, or null when no sync has run yet. 2.0: plus the goal. */
  /** Live Ops: rate check + upsert one lane in one DO request. */
  async pushLaneFeed(rules: Rule[], input: LaneFeedInput, now: number) {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    return { ...r, entry: upsertLane(this.q, input, now) };
  }
  async laneFeed() { return readLaneFeed(this.q); }

  async dashboard(now: number): Promise<DashboardResponse> {
    const goal = this.readGoal();
    // 2.1: the taps and the follow-up rule ride along; the page merges them over the rows.
    // Levi P2: the list is capped; anything older arrives summed in SQL (tapsOlder) and still counts.
    const taps = readListed(this.q), tapsOlder = readOlder(this.q, taps), followup = this.readFollowupRule();
    // 2.2: board ops, deletes still listed in the files and the sync state (vitals stopped in 2.3)
    const approvalInvoices = listApprovalInvoices(this.q);
    const botRows = new Map((this.sql.exec<{ bot_id: string; state: string; updated_at: number; since_: number | null }>(`SELECT bot_id, state, updated_at, since_ FROM status WHERE ${OPERATIONAL}`, ...ACTIVE_IDS).toArray()).map((r) => [r.bot_id, r]));
    const dayStart = etMidnight(now);
    const bots = ACTIVE_TEAM.map((m) => {
      const r = botRows.get(m.botId);
      const f = classify({ state: r?.state ?? 'idle', updatedAt: r?.updated_at ?? null, since: r?.since_ ?? null }, now, dayStart);
      const status = f.kind === 'quiet' || f.kind === 'none' ? 'no update' : f.kind === 'history' ? 'idle' : f.kind === 'stale' ? 'working (stale)' : f.kind;
      return { key: m.key, name: m.shortName, title: m.title, status, updatedAt: r?.updated_at ?? null, lastSeen: r?.updated_at ? agoLabel(Math.max(0, now - r.updated_at)) : null };
    });
    const activity = readActivity(this.q);
    const extra = { bots, laneOps: readLaneFeed(this.q), activity: activity.entries, activityAudit: activity.audit, ops: readOps(this.q, now), invoices: readInvoices(this.q).map((i) => ({ id: i.id, number: i.number, client: i.client, amountCents: i.amountCents, status: i.status, issuedDate: i.issuedDate, dueDate: i.dueDate, paidDate: i.paidDate, test: i.test === true, currency:i.currency, country:i.country, timezone:i.timezone, createdAt: i.createdAt })), cards: readCards(this.q), sync: this.syncState(), notes: notesMap(this.q), proposals: listAllProposals(this.q), research: latestResearchByKeys(this.q, Object.keys(notesMap(this.q)).concat(readManual(this.q).map((m)=>`prospect:${m.id}`))), jobs: listJobs(this.q), agreements: listAgreements(this.q), approvalInvoices, approvals: approvalInvoices };
    const row = this.sql.exec<{ received_at: number }>(`SELECT received_at FROM dashboard WHERE id = 1`).toArray()[0];
    const stored = this.mergedSnapshot(this.storedSnapshot());
    if (!stored) { const empty = { now, serverTime: now, snapshot: null, receivedAt: null, goal, taps, tapsOlder, followup, ...extra, deleted: [] as {key:string;title:string;at:number}[] }; return { ...empty, revision: this.revision() }; }
    const live = this.liveSnapshot(stored!);
    const bodyKeys = new Set(this.sql.exec<{key:string}>(`SELECT key FROM dashboard_body`).toArray().map((r)=>r.key));
    for (const p of live.snapshot.prospects) if (bodyKeys.has(`prospect:${p.id}`)) p.hasBody = true;
    for (const p of live.snapshot.projects) if (bodyKeys.has(`project:${p.id}`)) p.hasBody = true;
    for (const c of live.snapshot.communications) if (bodyKeys.has(`comm:${c.id}`)) c.hasBody = true;
    const full = { now, serverTime: now, snapshot: live.snapshot, receivedAt: row?.received_at ?? null, goal, taps, tapsOlder, followup, ...extra, deleted: live.stillInFiles }; return { ...full, revision: this.revision() };
  }

  // ---------- 3.9.1 activation: CRM storage, Signal, Stripe, portal ----------
  // Dual-write is additive and fail-safe: a CRM write failure is logged by
  // name only and never breaks the dashboard write that triggered it.
  // CRM_STORAGE_MODE=off is the rollback; cutover reads CRM as the record
  // for /api/crm/state while the dashboard keeps its existing read path
  // until Marco approves the cutover step separately.
  private crmMode() { return crmStorageMode(this.envRef.CRM_STORAGE_MODE); }
  private liveProspects() {
    const live = this.liveMerged();
    return live ? live.prospects : [];
  }
  private async dualWriteCrm(now: number) {
    if (this.crmMode() === 'off') return;
    try {
      const prospects = this.liveProspects();
      const sig = await sha256Hex(JSON.stringify(prospects.map((p) => [p.id, p.name, p.status, p.nextStep ?? null, p.nextStepDue ?? null, p.contact ?? null, p.website ?? null])));
      if (this.getMeta('crmDualSig') === sig) return;
      backfillCrm(this.q, prospects, now);
      this.setMeta('crmDualSig', sig);
    } catch (err) {
      console.error('virtual-office crm dual-write failed', err instanceof Error ? err.name : 'error');
    }
  }
  async crmState() {
    const mode = this.crmMode();
    return { mode, state: readCrmState(this.q), health: crmHealth(this.q, mode, this.liveProspects()) };
  }
  async crmBackfill(now: number) {
    const mode = this.crmMode();
    if (mode === 'off') return { mode, skipped: true as const, health: crmHealth(this.q, mode, this.liveProspects()) };
    const health = backfillCrm(this.q, this.liveProspects(), now);
    return { mode, skipped: false as const, health: { ...health, mode } };
  }
  async crmHealthInfo() {
    const mode = this.crmMode();
    return { ...crmHealth(this.q, mode, this.liveProspects()), signal: signalCounts(this.q),
      runnerLastHeartbeatAt: readOps(this.q, Date.now()).runner?.lastRunAt ?? null };
  }
  async signalList(limit = 200) { return { members: ['marco', 'iggy', 'killua'], messages: listSignalMessages(this.q, limit) }; }
  async signalPost(input: { clientId: string; from: MemberId; body: string; attachments?: SignalAttachmentIn[] }, now: number) {
    return postSignalMessage(this.q, input, now, !!(this.envRef.SIGNAL_ATTACHMENTS_KV || this.envRef.SIGNAL_ATTACHMENTS_R2));
  }
  async signalRead(member: MemberId, now: number, messageId?: string) { return markSignalRead(this.q, member, now, messageId); }
  async signalPin(messageId: string, pinned: boolean | undefined, now: number) { return setSignalPin(this.q, messageId, pinned, now); }
  async signalAttachment(attachmentId: string) { return getSignalAttachment(this.q, attachmentId); }
  async stripeWebhook(ev: StripeEvent, now: number) {
    // A paid event must land in CRM even before the first backfill runs.
    if (this.crmMode() !== 'off') await this.dualWriteCrm(now);
    return applyStripeWebhook(this.q, ev, now);
  }
  async portalIssue(companyId: string, days: number, now: number) { return issuePortalAccess(this.q, companyId, now, days); }
  async portalRevoke(id: string, now: number) { return { revoked: revokePortalAccess(this.q, id, now) }; }
  async portalList(now: number) { return { access: listPortalAccess(this.q, now) }; }
  async portalRead(token: string, now: number) { return portalSummary(this.q, token, now); }

  /** 3.4.12: lightweight revision for 30s auto-sync polling (full fetch only on change). */
  async dashboardRevision(now: number) {
    // Counter + two indexed reads only. Never call dashboard() here (see triggers above).
    const receivedAt = this.sql.exec<{ received_at: number }>(`SELECT received_at FROM dashboard WHERE id = 1`).toArray()[0]?.received_at ?? null;
    const runnerRow = this.sql.exec<{ value: string }>(`SELECT value FROM ops_kv WHERE key = 'runner'`).toArray()[0];
    let queue: number | null = null;
    try { queue = runnerRow ? (JSON.parse(runnerRow.value)?.queueDepth ?? null) : null; } catch { queue = null; }
    const approvals = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM invoice WHERE status = 'draft' AND deleted_at IS NULL`).one().n;
    return { revision: this.revision(), serverTime: now, receivedAt, sync: this.syncState(), queue, approvals };
  }
  private syncState() {
    return { postAt: numOrNull(this.getMeta('syncPostAt')), checkAt: numOrNull(this.getMeta('syncCheckAt')), todayAt: numOrNull(this.getMeta('syncTodayAt')), externalAt: numOrNull(this.getMeta('syncExternalAt')), open: openAsks(this.q) };
  }

  /** 2.0: one detail body, or null when none was synced for that key. */
  async dashboardItem(key: string): Promise<ItemResponse | null> {
    if (isDeleted(this.q, key)) return null;
    const row = this.sql.exec<{ key: string; title: string; source: string | null; text: string; links: string }>(`SELECT key, title, source, text, links FROM dashboard_body WHERE key = ?`, key).toArray()[0];
    if (!row) return null;
    const at = this.sql.exec<{ received_at: number }>(`SELECT received_at FROM dashboard WHERE id = 1`).toArray()[0]?.received_at ?? 0;
    let links: string[] = [];
    try { links = JSON.parse(row.links); } catch { /* none */ }
    return { key: row.key, title: row.title, source: row.source, text: row.text, links, receivedAt: at };
  }

  // ---------- 2.0: the revenue goal ----------

  private readGoal(): Goal {
    const raw = this.getMeta('goal');
    if (!raw) return { ...GOAL_DEFAULT };
    try {
      const g = JSON.parse(raw) as { amount: number; date: string; updatedAt: number };
      return { amount: g.amount, date: g.date, updatedAt: g.updatedAt, isDefault: false };
    } catch {
      return { ...GOAL_DEFAULT };
    }
  }

  /** Save a validated goal and log the change with its time. Keeps the last 200 changes. */
  async setGoal(rules: Rule[], amount: number, date: string, now: number): Promise<RateResult & { goal?: Goal }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    this.ctx.storage.transactionSync(() => {
      this.setMeta('goal', JSON.stringify({ amount, date, updatedAt: now }));
      this.sql.exec(`INSERT INTO goal_log (amount, date, at) VALUES (?, ?, ?)`, amount, date, now);
      this.sql.exec(`DELETE FROM goal_log WHERE id <= (SELECT MAX(id) FROM goal_log) - 200`);
    });
    return { ...r, goal: this.readGoal() };
  }

  // ---------- 2.1: taps ----------

  /** Runs one statement on this object's SQLite (the same shape node:sqlite gives the tests). */
  private q: Q = (s, ...args) => this.sql.exec(s, ...args).toArray() as Record<string, unknown>[];

  /**
   * The item's title from the latest sync, or undefined when the item is not in it (a tap on
   * something never synced is refused). The title is stored with the tap (Levi P3).
   */
  private itemTitle(key: string): string | null | undefined {
    if (isDeleted(this.q, key)) return undefined;
    try {
      const s = this.mergedSnapshot(this.storedSnapshot());
      if (!s) return undefined;
      const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
      if (kind === 'comm') { const c = s.communications.find((x) => x.id === id); return c ? (c.who ? `${c.title} for ${c.who}` : c.title) : undefined; }
      if (kind === 'prospect') { const p = s.prospects.find((x) => x.id === id); return p ? p.name : undefined; }
      if (kind === 'project') { const p = s.projects.find((x) => x.id === id); return p ? p.title : undefined; }
      return undefined;
    } catch { return undefined; }
  }

  /**
   * Log one validated tap. Order (Levi P3): the rate limit first, then a repeat of the same
   * client id (returns the first result, nothing new is written), then the sync check.
   * 'missing' when the item is not in the latest sync; 'conflict' when a client id is reused for
   * a different tap.
   */
  async addTap(rules: Rule[], tap: TapInput, now: number): Promise<RateResult & { tap?: Tap; missing?: boolean; duplicate?: boolean; conflict?: boolean; error?: string }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    if (tap.clientId) {
      const prev = byClientId(this.q, tap.clientId);
      if (prev) {
        const { clientMatch, ...first } = prev;
        return clientMatch(tap) ? { ...r, tap: first, duplicate: true } : { ...r, conflict: true };
      }
    }
    const title = this.itemTitle(tap.key);
    if (title === undefined) return { ...r, missing: true };
    if (tap.kind === 'approved') {
      const body = this.sql.exec<{ text: string }>(`SELECT text FROM dashboard_body WHERE key = ?`, tap.key).toArray()[0]?.text ?? '';
      const block = placeholderBlockFields([title, body], 'This draft');
      if (block) return { ...r, error: block };
    }
    const inserted = insertTap(this.q, tap, title, now);
    // 3.4: reply logged auto-advances the prospect forward to Replied (never demotes).
    if (tap.kind === 'replied') {
      const live = this.liveMerged();
      if (tap.key.startsWith('prospect:')) autoAdvanceProspect(this.q, live, tap.key, 'Replied', now);
      else if (tap.key.startsWith('comm:') && live) {
        const comm = live.communications.find((c) => `comm:${c.id}` === tap.key);
        if (comm?.who) {
          const match = live.prospects.find((p) => normalizeName(p.name) === normalizeName(comm.who!));
          if (match) autoAdvanceProspect(this.q, live, `prospect:${match.id}`, 'Replied', now);
        }
      }
    }
    return { ...r, tap: inserted };
  }

  /** 3.4: merged + live (undeleted) + card_log overlay snapshot for consistent reads. */
  private liveMerged(): DashboardSnapshot | null {
    const stored = this.mergedSnapshot(this.storedSnapshot());
    if (!stored) return null;
    return applyCards(this.liveSnapshot(stored!).snapshot, readCards(this.q)).snapshot;
  }
  private findLiveProspect(key: string) {
    if (!key.startsWith('prospect:') || isDeleted(this.q, key)) return null;
    return this.liveMerged()?.prospects.find((p) => `prospect:${p.id}` === key) ?? null;
  }

  /** Undo one tap (marks it, never deletes). Undoing twice is fine and keeps the first time. */
  async undoTap(rules: Rule[], id: number, now: number): Promise<RateResult & { tap?: Tap; missing?: boolean }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    const tap = undoTapRow(this.q, id, now);
    return tap ? { ...r, tap } : { ...r, missing: true };
  }

  /** 3.0.2: permanently delete one log entry. Undo stays for entries Marco only wants to reverse. */
  async deleteTap(rules: Rule[], id: number, now: number): Promise<RateResult & { tap?: Tap; missing?: boolean }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    const tap = deleteTapRow(this.q, id);
    return tap ? { ...r, tap } : { ...r, missing: true };
  }

  private readFollowupRule(): FollowupRule {
    const row = this.sql.exec<{ days: number; at: number }>(`SELECT days, at FROM followup_rule ORDER BY id DESC LIMIT 1`).toArray()[0];
    return row ? { days: row.days, updatedAt: row.at, isDefault: false } : { ...FOLLOWUP_DEFAULT };
  }

  async setFollowupRule(rules: Rule[], days: number, now: number): Promise<RateResult & { rule?: FollowupRule }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`INSERT INTO followup_rule (days, at) VALUES (?, ?)`, days, now);
      this.sql.exec(`DELETE FROM followup_rule WHERE id <= (SELECT MAX(id) FROM followup_rule) - 200`);
    });
    return { ...r, rule: this.readFollowupRule() };
  }

  async followupRule(): Promise<{ rule: FollowupRule; changes: { days: number; at: number }[] }> {
    const changes = this.sql.exec<{ days: number; at: number }>(`SELECT days, at FROM followup_rule ORDER BY id DESC LIMIT 20`).toArray().map((c) => ({ days: c.days, at: c.at }));
    return { rule: this.readFollowupRule(), changes };
  }

  /** 2.1: what GET /api/followups needs: the snapshot, the live taps and the rule. */
  async followupInputs(rules: Rule[], now: number): Promise<RateResult & { snapshot?: DashboardSnapshot | null; taps?: Tap[]; tapsOlder?: TapsOlder | null; rule?: FollowupRule }> {
    // Levi P3: GET /api/followups is rate limited like the dashboard push.
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    // 2.2: deleted items are gone, and board moves count (the same merge the page runs)
    const stored = this.mergedSnapshot(this.storedSnapshot());
    const snapshot = stored ? applyCards(this.liveSnapshot(stored!).snapshot, readCards(this.q)).snapshot : null;
    const taps = readListed(this.q);
    return { ...r, snapshot, taps, tapsOlder: readOlder(this.q, taps), rule: this.readFollowupRule() };
  }

  // ---------- 2.2: the board ----------

  /**
   * One move, edit or conflict choice. Order (as taps): the rate limit first, then a repeat of the
   * same client id (returns the first result; a different op with that id is a conflict), then the
   * sync check (an item not in the latest sync, or deleted, is missing). The base is the file's
   * value from the latest sync, taken here, never from the page.
   */
  async addCard(rules: Rule[], input: CardInput, now: number): Promise<RateResult & { op?: CardOp; missing?: boolean; duplicate?: boolean; conflict?: boolean; nothing?: boolean; duplicateName?: string }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    if (input.clientId) {
      const prev = cardByClientId(this.q, input.clientId);
      if (prev) return prev.kind === 'op' && prev.input === inputSig(input) ? { ...r, op: prev.op, duplicate: true } : { ...r, conflict: true };
    }
    const stored = this.mergedSnapshot(this.storedSnapshot());
    const found = stored && !isDeleted(this.q, input.key) ? rowOf(stored, input.key) : null;
    if (!found) return { ...r, missing: true };
    if (found.kind === 'prospect' && input.op === 'edit' && typeof input.fields.name === 'string') {
      const effective = applyCards(this.liveSnapshot(stored!).snapshot, readCards(this.q)).snapshot;
      const dupe = effective.prospects.find((x) => `prospect:${x.id}` !== input.key && normalizeName(x.name) === normalizeName(input.fields.name as string));
      if (dupe) return { ...r, duplicateName: dupe.name };
    }
    const file = fileFields(found.kind, found.row);
    let value: Fields = input.fields;
    if (input.op === 'resolve') {
      value = resolveFields(cardState(found.kind, input.key, file, readCards(this.q)), input.pick!);
      if (!Object.keys(value).length) return { ...r, nothing: true };
    }
    const base: Fields = Object.fromEntries(Object.keys(value).map((f) => [f, file[f] ?? null]));
    const title = 'name' in found.row ? found.row.name : found.row.title;
    const op = insertCard(this.q, input, value, base, title, now);
    if (found.kind === 'prospect') await this.dualWriteCrm(now);
    return { ...r, op };
  }

  async undoCard(rules: Rule[], id: number, now: number): Promise<RateResult & { op?: CardOp; missing?: boolean }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    const op = undoCardRow(this.q, id, now);
    return op ? { ...r, op } : { ...r, missing: true };
  }

  /**
   * Permanent delete (Marco, Nov 28). The page sends the name its confirm dialog showed; it must
   * match the item's current name, so a stale or forged request can't delete something else.
   * A repeat of the same client id returns the first result. Ops, taps and text all go at once.
   */
  async deleteCard(rules: Rule[], key: string, name: string, clientId: string | null, now: number): Promise<RateResult & { deleted?: { key: string; title: string; at: number; tapsRemoved: number; cascade?: ProspectCascadeCounts }; missing?: boolean; duplicate?: boolean; conflict?: boolean; wrongName?: boolean }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    if (clientId) {
      const prev = cardByClientId(this.q, clientId);
      if (prev) return prev.kind === 'delete' && prev.key === key ? { ...r, deleted: { key: prev.key, title: prev.title, at: prev.at, tapsRemoved: prev.tapsRemoved }, duplicate: true } : { ...r, conflict: true };
    }
    const stored = this.mergedSnapshot(this.storedSnapshot());
    if (!stored || isDeleted(this.q, key)) return { ...r, missing: true };
    // 3.0.2: messages delete the same way. The confirm shows the drawer title (who: title);
    // the raw message title is accepted too, so either wording Marco saw can confirm.
    if (key.startsWith('comm:')) {
      const c = stored.communications.find((x) => `comm:${x.id}` === key);
      if (!c) return { ...r, missing: true };
      const title = `${c.who ?? 'Unknown'}: ${c.title}`;
      if (name !== title && name !== c.title) return { ...r, wrongName: true };
      let tapsRemoved = 0;
      this.ctx.storage.transactionSync(() => {
        tapsRemoved = deleteItem(this.q, key, title, clientId, now);
        deleteNote(this.q, key);
        this.q(`DELETE FROM message_send WHERE item_key = ?`, key);
      });
      return { ...r, deleted: { key, title, at: now, tapsRemoved } };
    }
    const found = rowOf(stored, key);
    if (!found) return { ...r, missing: true };
    const view = applyCards(stored, readCards(this.q)).snapshot;
    const shown = rowOf(view, key)!.row;
    const title = 'name' in found.row ? found.row.name : found.row.title;
    if (name !== title && name !== ('name' in shown ? shown.name : shown.title)) return { ...r, wrongName: true };
    let tapsRemoved = 0;
    let cascade: ProspectCascadeCounts | undefined;
    this.ctx.storage.transactionSync(() => {
      tapsRemoved = deleteItem(this.q, key, title, clientId, now);
      deleteNote(this.q, key);
      deleteResearchForItem(this.q, key);
      this.q(`DELETE FROM message_send WHERE item_key = ?`, key);
      if (key.startsWith('prospect:')) {
        deleteManual(this.q, key.slice(9));
        cascade = deleteProspectCascade(this.q, key);
      }
    });
    return { ...r, deleted: { key, title, at: now, tapsRemoved, ...(cascade ? { cascade } : {}) } };
  }


  async saveNote(rules: Rule[], input: NoteInput, now: number) {
    const r = this.rate(rules, now); if (!r.ok) return r;
    if (input.text === null) { deleteNote(this.q, input.key); return { ...r, note: null }; }
    return { ...r, note: upsertNote(this.q, input.key, input.text, now) };
  }
  async researchQueue(rules: Rule[]) { const r=this.rate(rules,Date.now()); return r.ok?{...r,jobs:readResearchQueue(this.q)}:r; }
  async researchClaim(rules: Rule[], id: number, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; const job=claimResearch(this.q,id,now); return job?{...r,job}:{...r,missing:true}; }
  async researchComplete(rules: Rule[], id: number, body: ResearchBody, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const job=getResearchJob(this.q,id); if(!job||job.status!=='researching') return {...r,missing:true};
    this.ctx.storage.transactionSync(()=>{
      this.sql.exec(`INSERT INTO dashboard_body (key,title,source,text,links) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET title=excluded.title,source=excluded.source,text=excluded.text,links=excluded.links`, job.itemKey, body.title, 'Agent research', body.text, JSON.stringify(body.links));
      completeResearch(this.q,id,now);
    });
    return {...r,job:getResearchJob(this.q,id)};
  }
  async researchFail(rules: Rule[], id: number, error: string, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; const job=failResearch(this.q,id,error,now); return job?{...r,job}:{...r,missing:true}; }
  async invoicing(now: number) {
    const live=this.liveMerged();
    const projects=(live?.projects??[]).map((p)=>({id:p.id,title:p.title,client:p.client,value:p.value,stage:p.stage,updated:p.updated,test:p.test}));
    const jobs=listJobs(this.q);
    const payload=invoicingPayload(this.q, [...readyFromJobs(jobs as never), ...readyFromProjects(projects as never)], now);
    const seen=new Set<string>(); const clients: {name:string;source:'prospect'|'project'|'job';projectKey:string|null;projectTitle:string|null;jobId:number|null;currency?:string;country?:string|null;timezone?:string;language?:string;phoneCode?:string|null;addressCountry?:string|null;asyncNote?:string|null;sprint?:string|null;priceCents?:number|null}[]=[];
    const add=(c:typeof clients[number])=>{const k=`${c.source}:${c.name.toLowerCase()}:${c.projectKey??c.jobId??''}`; if(c.name&&!seen.has(k)){seen.add(k);clients.push(c);}};
    for(const j of jobs) if(!j.job.test) add({name:j.job.client,source:'job',projectKey:null,projectTitle:null,jobId:j.job.id,currency:j.job.currency,country:j.job.country,timezone:j.job.timezone,language:j.job.language,phoneCode:j.job.phoneCode,addressCountry:j.job.addressCountry,asyncNote:j.job.asyncNote,sprint:j.job.sprint,priceCents:j.job.priceCents});
    for(const p of live?.projects??[]) if(p.client&&!p.test) add({name:p.client,source:'project',projectKey:`project:${p.id}`,projectTitle:p.title,jobId:null,priceCents:typeof p.value==='number'&&p.value>0?Math.round(p.value*100):null});
    for(const p of live?.prospects??[]) if(!p.test) add({name:p.name,source:'prospect',projectKey:null,projectTitle:null,jobId:null,currency:p.currency,country:p.country,timezone:p.timezone,language:p.language,phoneCode:p.phoneCode,addressCountry:p.addressCountry,asyncNote:p.asyncNote});
    return {...payload, voidedReady: unifyReady(voidedReadyFromJobs(jobs as never)), clients: clients.slice(0,300), jobs: jobs.filter((j)=>!j.job.test).map((j)=>({id:j.job.id,client:j.job.client,sprint:j.job.sprint,status:j.job.status,priceCents:j.job.priceCents}))};
  }
  /** 3.3: create a job from an invoice and link them, or link an existing job. */
  async invoiceJobCreate(rules: Rule[], invoiceId: number, input: JobInput, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const inv=invoiceById(this.q,invoiceId); if(!inv||inv.deletedAt) return {...r,missing:true as const};
    if(inv.jobId) return {...r,error:`already linked to job #${inv.jobId}`};
    const created=createJob(this.q,input,now);
    if('error' in created) return {...r,error:created.error};
    this.q(`INSERT INTO job_invoice (job_id, invoice_id, kind) VALUES (?, ?, ?)`, created.job.job.id, invoiceId, `linked:${invoiceId}`);
    return {...r, job: created.job.job, invoice: invoiceById(this.q,invoiceId)};
  }
  async invoiceJobLink(rules: Rule[], invoiceId: number, jobId: number, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const inv=invoiceById(this.q,invoiceId); if(!inv||inv.deletedAt) return {...r,missing:true as const};
    if(inv.jobId) return {...r,error:`already linked to job #${inv.jobId}`};
    if(!getJobFull(this.q,jobId)) return {...r,error:'no such job'};
    this.q(`INSERT INTO job_invoice (job_id, invoice_id, kind) VALUES (?, ?, ?)`, jobId, invoiceId, `linked:${invoiceId}`);
    return {...r, invoice: invoiceById(this.q,invoiceId)};
  }
  async invoiceCreate(rules: Rule[], input: InvoiceInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...createInvoice(this.q,input,now)}; }
  async invoiceUpdate(rules: Rule[], id: number, edit: InvoiceEditInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...updateInvoice(this.q,id,edit,now)}; }
  async invoiceStatus(rules: Rule[], id: number, input: StatusInput, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    if(input.status==='sent'){const inv=invoiceById(this.q,id); const block=inv?placeholderBlockFields([inv.client,inv.description,...(inv.lineItems??[]).map((l)=>l.description)],'This invoice'):null; if(block) return {...r,error:block};}
    return {...r,...changeInvoiceStatus(this.q,id,input,now)};
  }
  async invoiceDelete(rules: Rule[], id: number, confirmNumber: string, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...deleteInvoice(this.q,id,confirmNumber,now)}; }
  async invoiceExport(now: number) { return invoiceCsv(this.q, now); }


  async proposalCreate(rules: Rule[], input: ProposalInput, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const created=storeProposal(this.q,input,now);
    if('draft' in created && !created.duplicate) autoAdvanceProspect(this.q,this.liveMerged(),input.prospectKey,'Proposal',now);
    return {...r,...created};
  }
  async proposalStatus(rules: Rule[], id: number, status: ProposalStatus, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    if(status==='approved'){const d=getProposalDraft(this.q,id); const block=d?placeholderBlockFields([d.clientName,d.company,d.projectName,d.coreProblem,d.problemDetail,d.successOutcome,d.primaryOutcome,d.operationalOutcome,d.measurementOutcome],'This proposal'):null; if(block) return {...r,error:block};}
    return {...r,...setProposalStatus(this.q,id,status,now)};
  }
  async proposalDelete(rules: Rule[], id: number, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...deleteProposalDraft(this.q,id)}; }
  async proposalDownload(id: number) { const d=getProposalDraft(this.q,id); return d?{draft:d,html:renderProposalHtml(d)}:null; }
  // 3.1 preview: agreements. Marco-only dashboard routes; acceptance is recorded
  // by Marco with date + method, never signed or sent by the office.
  async agreementCreate(rules: Rule[], proposalId: number, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...createAgreementForProposal(this.q,proposalId,now)}; }
  async agreementStatus(rules: Rule[], id: number, input: AgreementStatusInput, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const res=setAgreementStatus(this.q,id,input,now);
    if('agreement' in res && res.agreement.status==='accepted') autoAdvanceProspect(this.q,this.liveMerged(),res.agreement.prospectKey,'Won',now);
    return {...r,...res};
  }

  // ---------- 3.1 preview: jobs ----------
  // Marco's writes come through the step-up dashboard routes; agents only ever get
  // the shared-token routes (list, claim/complete/block, Draft deliverables).
  async jobCreate(rules: Rule[], input: JobInput, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const targetKey=input.prospectKey ?? (input.proposalId !== null ? getProposalDraft(this.q, input.proposalId)?.prospectKey ?? null : null);
    if(input.prospectKey !== null && !this.findLiveProspect(input.prospectKey)) {
      return {...r, error:`no such prospect: ${input.prospectKey}`, missingProspect: true as const};
    }
    const targetProspect=targetKey ? this.findLiveProspect(targetKey) : null;
    const prospectTest=targetProspect?.test === true;
    const prospectAsyncNote=targetProspect?.asyncNote ?? null;
    return {...r,...createJob(this.q,input,now,'Marco',{prospectTest,prospectAsyncNote})};
  }
  async jobLinkProspect(rules: Rule[], jobId: number, prospectKey: string, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const prospect=this.findLiveProspect(prospectKey);
    if(!prospect) return {...r, error:`no such prospect: ${prospectKey}`, missingProspect: true as const};
    return {...r,...linkJobProspect(this.q,jobId,prospectKey,now,{prospectName:prospect.name,prospectTest:prospect.test})};
  }
  async jobDelete(rules: Rule[], id: number, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    let res: DeleteJobResult = { missing: true };
    this.ctx.storage.transactionSync(() => {
      res = deleteJobCascade(this.q, id);
      if ('deleted' in res) this.q(`DELETE FROM message_send WHERE item_key = ?`, `job:${id}`);
    });
    return {...r,...(res as DeleteJobResult)};
  }
  async jobStatus(rules: Rule[], id: number, status: JobStatus, now: number, opts?: SetJobStatusOptions) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...setJobStatus(this.q,id,status,now,'Marco',opts)}; }
  async jobPhase(rules: Rule[], id: number, phase: string, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...setJobPhase(this.q,id,phase,now)}; }
  async jobGa4(rules: Rule[], id: number, input: Ga4Input, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...setJobGa4(this.q,id,input,now)}; }
  async jobTaskCreate(rules: Rule[], jobId: number, input: Parameters<typeof addTask>[2], now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...addTask(this.q,jobId,input,now)}; }
  /** A partial task patch: merged over the stored task, then validated as a whole. */
  async jobTaskUpdate(rules: Rule[], jobId: number, taskId: number, patch: Record<string, unknown>, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const full=getJobFull(this.q,jobId);
    const before=full?.tasks.find((t)=>t.id===taskId);
    if(!full||!before) return {...r,missing:true as const};
    const allowed=['title','owner','status','due','note','sort'];
    for(const k of Object.keys(patch)) if(!allowed.includes(k)) return {...r,error:`unknown field: ${k}`};
    if(!Object.keys(patch).length) return {...r,error:'nothing to update'};
    const merged={title:before.title,owner:before.owner,status:before.status,due:before.due,note:before.note,sort:before.sort,...patch};
    const parsed=parseTaskInput(merged);
    if(!parsed.ok) return {...r,error:parsed.error};
    const next: TaskPatch={};
    for(const k of allowed as (keyof TaskPatch)[]) if(k in patch) (next as Record<string,unknown>)[k]=parsed.value[k];
    return {...r,...updateTask(this.q,jobId,taskId,next,now)};
  }
  async jobDeliverableCreate(rules: Rule[], jobId: number, input: DeliverableInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...addDeliverable(this.q,jobId,input,'Marco',now)}; }
  async jobDeliverableStatus(rules: Rule[], jobId: number, deliverableId: number, status: DeliverableStatus, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    if(status==='Approved'){const d=getJobFull(this.q,jobId)?.deliverables.find((x)=>x.id===deliverableId); const block=d?placeholderBlockFields([d.title,d.content],'This deliverable'):null; if(block) return {...r,error:block};}
    return {...r,...setDeliverableStatus(this.q,jobId,deliverableId,status,now)};
  }
  async jobInvoiceCreate(rules: Rule[], jobId: number, kind: InvoiceKind, now: number, reissue = false, asyncNote?: string | null) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...createJobInvoice(this.q,jobId,kind,now,'Marco',reissue,asyncNote)}; }
  async jobHandoffCreate(rules: Rule[], jobId: number, input: HandoffInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...createHandoff(this.q,jobId,input,now)}; }
  async handoffStatus(rules: Rule[], id: number, status: HandoffStatus, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    if(status==='Approved'){const h=getHandoff(this.q,id); const block=h?placeholderBlockFields([h.summary,h.nextSteps],'This handoff'):null; if(block) return {...r,error:block};}
    return {...r,...setHandoffStatus(this.q,id,status,now)};
  }
  async handoffDownload(id: number) {
    const handoff=getHandoff(this.q,id); if(!handoff) return null;
    const full=getJobFull(this.q,handoff.jobId); if(!full) return null;
    return { handoff, html: renderHandoffHtml(full,handoff) };
  }
  async agentJobs(rules: Rule[], now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,jobs:listJobs(this.q)}; }
  async agentJobTask(rules: Rule[], jobId: number, taskId: number, action: AgentTaskAction, note: string | null, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...agentTaskAction(this.q,jobId,taskId,action,note,now)}; }
  async agentJobDeliverable(rules: Rule[], jobId: number, input: DeliverableInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r,...addDeliverable(this.q,jobId,input,'Agent',now)}; }
  // 3.2: Marco's ops writes (snooze/reviewed/notification reads, message sends)
  // and the agent runner heartbeat. Additive tables only (worker/ops-store.ts).
  async opsAction(rules: Rule[], input: OpsAction, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r, ops: applyOpsAction(this.q, input, now)}; }
  async activityCreate(rules: Rule[], input: ActivityInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r, entry: createActivity(this.q, input, now)}; }
  async activityUpdate(rules: Rule[], id: number, input: ActivityInput, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; const entry=updateActivity(this.q,id,input,now); return entry ? {...r, entry} : {...r, missing:true}; }
  async activityDelete(rules: Rule[], id: number, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; const entry=deleteActivity(this.q,id,now); return entry ? {...r, entry} : {...r, missing:true}; }
  async messageSend(rules: Rule[], input: SendInput, now: number) {
    const r=this.rate(rules,now); if(!r.ok)return r;
    const live=this.liveMerged();
    let recipient=input.recipient??null;
    if(!recipient){
      if(input.key.startsWith('prospect:')) recipient=live?.prospects.find((p)=>`prospect:${p.id}`===input.key)?.name??null;
      else if(input.key.startsWith('job:')) recipient=getJob(this.q,Number(input.key.slice(4)))?.client??null;
      else if(input.key.startsWith('comm:')) { const c=live?.communications.find((x)=>`comm:${x.id}`===input.key); recipient=c?(c.who??c.title):null; }
    }
    const send=recordSend(this.q, {...input, recipient}, now);
    if(input.key.startsWith('job:')) {
      const jobId=Number(input.key.slice(4));
      const job=getJob(this.q,jobId);
      if(job) {
        const label = send.sendKind === 'reply' ? 'Reply logged' : send.sendKind === 'actually-sent' ? 'Message sent (confirmed)' : 'Message logged as sent';
        logEvent(this.q,jobId,job.prospectKey,'message.sent',`${label} via ${send.channel} (${send.sentDate}${send.outcome?`; ${send.outcome}`:''}; follow-up ${send.replyDue}, +3 business days after outreach)`,'Marco',now);
      }
    }
    if(input.sendKind==='reply' && input.key.startsWith('prospect:')) {
      autoAdvanceProspect(this.q, live, input.key, 'Replied', now);
    }
    return {...r, send};
  }
  async runnerHeartbeat(rules: Rule[], beat: Omit<RunnerStatus, 'lastRunAt'>, now: number) { const r=this.rate(rules,now); if(!r.ok)return r; return {...r, runner: recordHeartbeat(this.q, beat, now)}; }

  /** GET /api/board-changes for the owning bots: ops and deletes, keys and titles only, no bodies. */
  async boardChanges(rules: Rule[], now: number): Promise<RateResult & { changes?: BoardChanges }> {
    const r = this.rate(rules, now);
    if (!r.ok) return r;
    const ops = readCards(this.q, 500);
    const stored = this.mergedSnapshot(this.storedSnapshot());
    const conflicts = stored ? applyCards(this.liveSnapshot(stored!).snapshot, ops).conflicts.map((c) => ({ key: c.key, fields: c.conflicts })) : [];
    return { ...r, changes: {
      now,
      note: 'Marco moved or edited these on the dashboard. Update the brief files to match; conflicts wait for Marco. Never contact a client from this.',
      ops: ops.map((o) => ({ id: o.id, key: o.key, title: o.title, op: o.op, value: o.value, fileBefore: o.base, at: o.at, undone: o.undoneAt !== null })),
      deleted: readDeleted(this.q),
      conflicts,
    } };
  }

  async goal(): Promise<{ goal: Goal; changes: GoalChange[] }> {
    const changes = this.sql.exec<{ amount: number; date: string; at: number }>(`SELECT amount, date, at FROM goal_log ORDER BY id DESC LIMIT 20`).toArray().map((c) => ({ amount: c.amount, date: c.date, at: c.at }));
    return { goal: this.readGoal(), changes };
  }

  /** Every push replaces `with`: a push without it clears any meeting, handoff or blockedOn. */
  async setStatus(botId: string, state: BotState, line: string, now: number, w: With | null = null): Promise<void> {
    const prev = this.sql.exec<{ state: string; since_: number | null; updated_at: number }>(`SELECT state, since_, updated_at FROM status WHERE bot_id = ?`, botId).toArray()[0];
    // since: when this state began. Same state again keeps it, a new state starts it now.
    const since = nextSince(prev, state, now);
    // Only a change of state goes in the log. A new line on the same state just updates the status row.
    if (!prev || prev.state !== state) {
      this.sql.exec(`INSERT INTO history (bot_id, state, from_state, line, at) VALUES (?, ?, ?, ?, ?)`, botId, state, prev ? prev.state : null, line, now);
      this.sql.exec(`DELETE FROM history WHERE ${OPERATIONAL} AND (at < ? OR id <= (SELECT MAX(id) FROM history) - ?)`, ...ACTIVE_IDS, now - HISTORY_KEEP_MS, HISTORY_KEEP_ROWS);
    }
    this.sql.exec(
      `INSERT INTO status (bot_id, state, line, updated_at, with_, since_) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(bot_id) DO UPDATE SET state = excluded.state, line = excluded.line, updated_at = excluded.updated_at, with_ = excluded.with_, since_ = excluded.since_`,
      botId, state, line, now, w ? JSON.stringify(w) : null, since,
    );
  }

  async setUsage(reading: Omit<UsageReading, 'receivedAt'>, now: number): Promise<void> {
    this.setMeta('usage', JSON.stringify({ ...reading, receivedAt: now }));
    // Phase 1: its own key. Usage pushes no longer count as the feed being live.
    this.setMeta('lastUsagePush', String(now));
  }

  async heartbeat(now: number): Promise<void> {
    this.setMeta('lastHeartbeat', String(now));
    const ops = readOps(this.q, now);
    const sync = this.syncState();
    automationTick(this.q, { now, syncAt: Math.max(sync.todayAt ?? 0, sync.postAt ?? 0) || null, externalAt: sync.externalAt, runnerAt: ops.runner?.lastRunAt ?? null, queueDepth: ops.runner?.queueDepth ?? null, backupAt: ops.automation.backupAt, quotaExceeded: isQuotaErrorText(this.migrationError) || isQuotaErrorText(this.metaError) });
  }
  async automationAlerts() { return readOps(this.q, Date.now()).automation; }
  async ackAutomation(id: string, now: number) { return ackAutomationAlert(this.q, id, now); }
  async markBackup(at: number, source: string) { return recordBackup(this.q, at, source); }

  async snapshot(now: number): Promise<OfficeSnapshot> {
    const rows = this.sql
      .exec<{ bot_id: string; state: string; line: string; updated_at: number; with_: string | null; since_: number | null }>(`SELECT bot_id, state, line, updated_at, with_, since_ FROM status WHERE ${OPERATIONAL}`, ...ACTIVE_IDS)
      .toArray();
    const byId = new Map(rows.map((r) => [r.bot_id, r]));
    const dayStart = etMidnight(now);
    // Marco is not a bot: pushes for him are rejected, and any old row of his is skipped
    // above and here, so it never reaches bots, waiting, the counts or lastPush (Live).
    const bots: BotSnapshot[] = ACTIVE_TEAM.map((m) => {
      const r = byId.get(m.botId);
      if (!r) return { botId: m.botId, state: 'idle', line: '', updatedAt: null, stale: false, since: null, with: null };
      const state = r.state as BotState;
      const since = rowSince(r);
      return {
        botId: m.botId,
        state,
        line: r.line,
        updatedAt: r.updated_at,
        stale: classify({ state, updatedAt: r.updated_at, since }, now, dayStart).kind === 'stale',
        since,
        with: readWith(r.with_, m.botId),
      };
    });
    const usageRaw = this.getMeta('usage');
    // Phase 1: the feed is live only when a bot pushed a status. The newest status row is
    // exactly that, so no extra bookkeeping is needed (and old usage-only pushes can't count).
    const lastUsagePush = numOrNull(this.getMeta('lastUsagePush'));
    const lastHeartbeat = numOrNull(this.getMeta('lastHeartbeat'));
    const watchingSince = numOrNull(this.getMeta('watchingSince')) ?? now;
    const history = this.sql
      .exec<{ bot_id: string; state: string; from_state: string | null; line: string; at: number }>(
        `SELECT bot_id, state, from_state, line, at FROM history WHERE ${OPERATIONAL} ORDER BY id DESC LIMIT ?`, ...ACTIVE_IDS, FEED_ITEMS)
      .toArray()
      .map((r) => ({ botId: r.bot_id, state: r.state as BotState, from: r.from_state as BotState | null, line: r.line, at: r.at }));
    const since = dayStart;
    const today: TodaySummary = { since, done: [], waiting: [], error: [] };
    const seen = { done: new Set<string>(), error: new Set<string>() };
    for (const r of this.sql.exec<{ bot_id: string; state: string }>(`SELECT bot_id, state FROM history WHERE at >= ? AND ${OPERATIONAL} ORDER BY id`, since, ...ACTIVE_IDS)) {
      if ((r.state === 'done' || r.state === 'error') && !seen[r.state].has(r.bot_id)) {
        seen[r.state].add(r.bot_id);
        today[r.state].push(r.bot_id);
      }
    }
    // Waiting on Marco: bots whose latest real push is "waiting", oldest wait first.
    for (const q of waitingQueue(bots, now)) today.waiting.push(q.botId);
    return {
      now,
      bots,
      history,
      today,
      historySince: numOrNull(this.getMeta('historySince')),
      usage: usageRaw ? (JSON.parse(usageRaw) as UsageReading) : null,
      feed: feedOf({ bots, watchingSince, lastUsagePush, lastHeartbeat }, now),
      founding: (() => { try { const r=this.sql.exec<{n:number}>(`SELECT COUNT(*) n FROM (SELECT lower(prospect_key) k FROM agreement WHERE status='accepted' AND sprint='discovery' AND price_cents=40000 UNION SELECT lower(coalesce(j.prospect_key,j.client)) FROM job j JOIN job_invoice ji ON ji.job_id=j.id JOIN invoice i ON i.id=ji.invoice_id WHERE j.sprint='discovery' AND j.price_cents=40000 AND coalesce(j.test,0)=0 AND i.status='paid' AND i.deleted_at IS NULL)`).one(); const claimed=Math.min(3,Number(r.n)||0); const open=3-claimed; return {total:3,claimed,open,label:`${open} founding ${open===1?'spot':'spots'} open · $400 Discovery · first 3`}; } catch { return {total:3,claimed:0,open:3,label:'3 founding spots open · $400 Discovery · first 3'}; } })(),
    };
  }

  /** Phase 1: who is waiting on Marco, oldest first, with ages. Read only. */
  async waiting(now: number): Promise<WaitingList> {
    const snap = await this.snapshot(now);
    const byId = new Map(snap.bots.map((b) => [b.botId, b]));
    return {
      now,
      waiting: waitingQueue(snap.bots, now).map((q) => ({ ...q, name: TEAM.find((m) => m.botId === q.botId)?.shortName ?? q.botId, line: byId.get(q.botId)?.line ?? '' })),
    };
  }

  /** Returns true if this IP may try a password right now. */
  async loginAllowed(ip: string, now: number): Promise<boolean> {
    try {
      this.sql.exec(`DELETE FROM login_fail WHERE at < ?`, now - LOGIN_WINDOW_MS);
      const row = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM login_fail WHERE ip = ?`, ip).one();
      return row.n < LOGIN_MAX_FAILS;
    } catch (err) {
      // 3.4.15: throttle storage broken must not lock Marco out; the password
      // check in the Worker still gates entry.
      console.error('virtual-office loginAllowed failed', err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      return true;
    }
  }

  async loginFailed(ip: string, now: number): Promise<void> {
    try { this.sql.exec(`INSERT INTO login_fail (ip, at) VALUES (?, ?)`, ip, now); } catch { /* throttle only */ }
  }

  /** Clears the IP's failures and returns the current session version to sign the new cookie with. */
  async loginSucceeded(ip: string): Promise<number> {
    try { this.sql.exec(`DELETE FROM login_fail WHERE ip = ?`, ip); } catch { /* throttle only */ }
    return this.currentSessionVersion();
  }

  // ---------- 2.0: sessions and the dashboard step-up ----------

  private currentSessionVersion(): number {
    const v = Number(this.getMeta('sessionVersion') ?? '1');
    return Number.isInteger(v) && v >= 1 ? v : 1;
  }

  /** The session version every cookie must carry. Starts at 1 (so 1.x cookies keep working). */
  async sessionVersion(): Promise<number> {
    return this.currentSessionVersion();
  }

  /** "Log out everywhere": bump the version, so every cookie signed before stops working at once. */
  async revokeSessions(now: number): Promise<number> {
    const next = this.currentSessionVersion() + 1;
    this.setMeta('sessionVersion', String(next));
    this.setMeta('sessionsRevokedAt', String(now));
    return next;
  }

  /**
   * TOTP replay guard: accept a matched time step only if it is newer than the last one used.
   * Check and write happen in one Durable Object call, so two tabs cannot use the same code.
   */
  async useTotpStep(step: number): Promise<boolean> {
    const last = Number(this.getMeta('totpLastStep') ?? '-1');
    if (Number.isFinite(last) && step <= last) return false;
    this.setMeta('totpLastStep', String(step));
    return true;
  }

  async lastTotpStep(): Promise<number | null> {
    return numOrNull(this.getMeta('totpLastStep'));
  }

  // ---------- Applications queue ----------

  async intakeApplication(input: ApplicationIntakeInput, now: number): Promise<IntakeResult> {
    ensureApplicationsSchema(this.q);
    return insertApplication(this.q, input, now);
  }

  async listApplications(): Promise<{ applications: ApplicationRecord[]; counts: Record<string, number> }> {
    ensureApplicationsSchema(this.q);
    return {
      applications: listApplications(this.q),
      counts: applicationsCounts(this.q),
    };
  }

  async updateApplication(id: string, patch: { status?: ApplicationStatus; notes?: string }, now: number): Promise<ApplicationRecord | null> {
    ensureApplicationsSchema(this.q);
    return updateApplicationReview(this.q, id, patch, now);
  }

  /** One-time recovery codes: true the first time a hash is used, false after that. */
  async useRecoveryHash(hash: string, now: number): Promise<boolean> {
    const seen = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM recovery_used WHERE hash = ?`, hash).one();
    if (seen.n > 0) return false;
    this.sql.exec(`INSERT INTO recovery_used (hash, at) VALUES (?, ?)`, hash, now);
    return true;
  }

  async recoveryUsedCount(): Promise<number> {
    return this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM recovery_used`).one().n;
  }
}

/** 2.2: what GET /api/board-changes returns. */
export interface BoardChanges {
  now: number;
  note: string;
  ops: { id: number; key: string; title: string | null; op: string; value: Fields; fileBefore: Fields; at: number; undone: boolean }[];
  deleted: { key: string; title: string; at: number }[];
  conflicts: { key: string; fields: { field: string; mine: string | number | boolean | null; file: string | number | boolean | null }[] }[];
}

/** Stored `with` back to an object. Only ever written by setStatus after validation. */
function readWith(v: string | null, self: string): With | null {
  if (!v) return null;
  try {
    const o = JSON.parse(v) as With;
    if (!['meeting', 'handoff', 'blocked'].includes(o.mode) || !Array.isArray(o.ids)) return null;
    const parsed = parseWith(formatWith(o), self, ROSTER);
    return parsed.ok ? parsed.value : null;
  } catch {
    return null;
  }
}

function numOrNull(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
