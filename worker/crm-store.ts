// 3.9.1 activation preview: CRM + Signal storage in the OfficeState Durable
// Object SQLite. Additive tables beside the existing prospect/card/manual
// data; nothing existing is altered or deleted, so rollback is the
// CRM_STORAGE_MODE flag (off) plus the old code ignoring these tables.
// Pure SQL through `q` (same shape as tap-store) so node:sqlite tests run
// the exact statements the Durable Object runs. No secret values ever pass
// through here except a portal token in flight to its SHA-256 hash, and a
// Stripe webhook secret in flight to HMAC verification; neither is stored
// or logged.
import {
  migrateProspects, emptyState, tasksFromDeals, crmInvariants, applyStripeEvent,
  type CrmState, type StripeEvent, type Company, type Deal,
} from '../src/crm';
import { SIGNAL_MEMBERS, validateAttachment, type MemberId, type Receipt } from '../src/signal-room';
import type { Q } from './tap-store';
import { b64url, safeEqual, sha256Hex } from './crypto';

export type CrmStorageMode = 'off' | 'dual' | 'cutover';
/** Rollback flag. Unset = dual (additive dual-write, dashboard unchanged).
 *  An unrecognized value fails safe to off. */
export function crmStorageMode(raw: string | undefined): CrmStorageMode {
  if (raw === undefined || raw === '') return 'dual';
  return raw === 'off' || raw === 'dual' || raw === 'cutover' ? raw : 'off';
}

export const CRM_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS crm_companies (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT, website TEXT, source TEXT,
    test INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS crm_contacts (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL, name TEXT, role TEXT,
    primary_contact INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS crm_contacts_company ON crm_contacts (company_id)`,
  `CREATE TABLE IF NOT EXISTS crm_identities (
    id TEXT PRIMARY KEY, contact_id TEXT NOT NULL, company_id TEXT NOT NULL,
    channel TEXT NOT NULL, handle TEXT NOT NULL, normalized TEXT NOT NULL,
    consent TEXT NOT NULL DEFAULT 'unknown', verified INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS crm_identities_lookup ON crm_identities (channel, normalized)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS crm_identities_contact ON crm_identities (contact_id, channel, normalized)`,
  `CREATE TABLE IF NOT EXISTS crm_deals (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL, stage TEXT NOT NULL, confidence TEXT,
    next_step TEXT, next_step_due TEXT, owner TEXT NOT NULL,
    founding INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS crm_deals_company ON crm_deals (company_id)`,
  `CREATE TABLE IF NOT EXISTS crm_activities (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL, deal_id TEXT, kind TEXT NOT NULL,
    at TEXT NOT NULL, actor TEXT NOT NULL, summary TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS crm_activities_company ON crm_activities (company_id, at)`,
  `CREATE TABLE IF NOT EXISTS crm_tasks (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL, deal_id TEXT, title TEXT NOT NULL,
    owner TEXT NOT NULL, due TEXT, done INTEGER NOT NULL DEFAULT 0, done_at TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS crm_tasks_company ON crm_tasks (company_id, due)`,
  // Portal access: SHA-256 hash of the token only, never the token itself.
  `CREATE TABLE IF NOT EXISTS crm_portal_access (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS crm_portal_company ON crm_portal_access (company_id)`,
  // Idempotency ledger for external events (Stripe first). Metadata only:
  // no payloads, no email addresses, no amounts beyond what the CRM
  // activity itself records.
  `CREATE TABLE IF NOT EXISTS crm_events (
    event_id TEXT PRIMARY KEY, source TEXT NOT NULL, type TEXT NOT NULL,
    company_id TEXT, received_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS crm_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
] as const;

export const SIGNAL_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS signal_messages (
    id TEXT PRIMARY KEY, client_id TEXT NOT NULL UNIQUE, from_member TEXT NOT NULL,
    body TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS signal_receipts (
    message_id TEXT NOT NULL, member_id TEXT NOT NULL, state TEXT NOT NULL,
    updated_at INTEGER NOT NULL, PRIMARY KEY (message_id, member_id))`,
  // Attachment metadata only. storage_key stays NULL until KV/R2 is bound;
  // storage_status says so plainly instead of claiming a binary exists.
  `CREATE TABLE IF NOT EXISTS signal_attachments (
    id TEXT PRIMARY KEY, message_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
    size_kb INTEGER NOT NULL, storage_key TEXT, storage_status TEXT NOT NULL,
    created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS signal_attachments_message ON signal_attachments (message_id)`,
] as const;

export function ensureCrmSchema(q: Q): void { for (const sql of CRM_SCHEMA_SQL) q(sql); }
export function ensureSignalSchema(q: Q): void { for (const sql of SIGNAL_SCHEMA_SQL) q(sql); }

const n = (v: unknown): number => Number(v ?? 0);
const s = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export function upsertCrmState(q: Q, state: CrmState, now: number): void {
  for (const co of state.companies) {
    q(`INSERT INTO crm_companies (id, name, area, website, source, test, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, area=excluded.area, website=excluded.website,
         source=excluded.source, test=excluded.test, updated_at=excluded.updated_at`,
      co.id, co.name, co.area, co.website, co.source, co.test ? 1 : 0, now, now);
    for (const ct of co.contacts) {
      q(`INSERT INTO crm_contacts (id, company_id, name, role, primary_contact, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id, name=excluded.name,
           role=excluded.role, primary_contact=excluded.primary_contact, updated_at=excluded.updated_at`,
        ct.id, co.id, ct.name, ct.role, ct.primary ? 1 : 0, now, now);
      for (const idn of ct.identities) {
        q(`INSERT INTO crm_identities (id, contact_id, company_id, channel, handle, normalized, consent, verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET contact_id=excluded.contact_id, company_id=excluded.company_id,
             channel=excluded.channel, handle=excluded.handle, normalized=excluded.normalized,
             consent=excluded.consent, verified=excluded.verified, updated_at=excluded.updated_at`,
          idn.id, ct.id, co.id, idn.channel, idn.handle, idn.normalized, idn.consent, idn.verified ? 1 : 0, now, now);
      }
    }
  }
  for (const d of state.deals) {
    q(`INSERT INTO crm_deals (id, company_id, stage, confidence, next_step, next_step_due, owner, founding, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id, stage=excluded.stage,
         confidence=excluded.confidence, next_step=excluded.next_step, next_step_due=excluded.next_step_due,
         owner=excluded.owner, founding=excluded.founding, updated_at=excluded.updated_at`,
      d.id, d.companyId, d.stage, d.confidence, d.nextStep, d.nextStepDue, d.owner, d.founding ? 1 : 0, now, now);
  }
  for (const a of state.activities) {
    q(`INSERT INTO crm_activities (id, company_id, deal_id, kind, at, actor, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id, deal_id=excluded.deal_id,
         kind=excluded.kind, at=excluded.at, actor=excluded.actor, summary=excluded.summary`,
      a.id, a.companyId, a.dealId, a.kind, a.at, a.actor, a.summary, now);
  }
  for (const t of state.tasks) {
    q(`INSERT INTO crm_tasks (id, company_id, deal_id, title, owner, due, done, done_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id, deal_id=excluded.deal_id,
         title=excluded.title, owner=excluded.owner, due=excluded.due, done=excluded.done,
         done_at=excluded.done_at, updated_at=excluded.updated_at`,
      t.id, t.companyId, t.dealId, t.title, t.owner, t.due, t.done ? 1 : 0, t.doneAt, now, now);
  }
}

const slugKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'unknown';

export function readCrmState(q: Q): CrmState {
  const identities = q(`SELECT id, contact_id, company_id, channel, handle, normalized, consent, verified FROM crm_identities ORDER BY id`);
  const contacts = q(`SELECT id, company_id, name, role, primary_contact FROM crm_contacts ORDER BY primary_contact DESC, id`);
  const companies: Company[] = q(`SELECT id, name, area, website, source, test FROM crm_companies ORDER BY name, id`).map((r) => ({
    id: String(r.id), name: String(r.name), area: s(r.area), website: s(r.website), source: s(r.source),
    test: n(r.test) === 1,
    contacts: contacts.filter((c) => c.company_id === r.id).map((c) => ({
      id: String(c.id), companyId: String(c.company_id), name: s(c.name), role: s(c.role),
      primary: n(c.primary_contact) === 1,
      identities: identities.filter((i) => i.contact_id === c.id).map((i) => ({
        id: String(i.id), contactId: String(i.contact_id),
        channel: String(i.channel) as Company['contacts'][number]['identities'][number]['channel'],
        handle: String(i.handle), normalized: String(i.normalized),
        consent: String(i.consent) as 'unknown' | 'allowed' | 'do-not-contact',
        verified: n(i.verified) === 1,
      })),
    })),
  }));
  const deals: Deal[] = q(`SELECT id, company_id, stage, confidence, next_step, next_step_due, owner, founding FROM crm_deals ORDER BY id`).map((r) => ({
    id: String(r.id), companyId: String(r.company_id), stage: String(r.stage) as Deal['stage'],
    confidence: s(r.confidence), nextStep: s(r.next_step), nextStepDue: s(r.next_step_due),
    owner: String(r.owner), founding: n(r.founding) === 1,
  }));
  const activities = q(`SELECT id, company_id, deal_id, kind, at, actor, summary FROM crm_activities ORDER BY at, id`).map((r) => ({
    id: String(r.id), companyId: String(r.company_id), dealId: s(r.deal_id),
    kind: String(r.kind) as CrmState['activities'][number]['kind'], at: String(r.at),
    actor: String(r.actor), summary: String(r.summary),
  }));
  const tasks = q(`SELECT id, company_id, deal_id, title, owner, due, done, done_at FROM crm_tasks ORDER BY id`).map((r) => ({
    id: String(r.id), companyId: String(r.company_id), dealId: s(r.deal_id), title: String(r.title),
    owner: String(r.owner), due: s(r.due), done: n(r.done) === 1, doneAt: s(r.done_at),
  }));
  const seen = new Map<string, string[]>();
  for (const co of companies) {
    const keys = [`name:${slugKey(co.name)}`,
      ...co.contacts.flatMap((c) => c.identities.map((i) => `${i.channel}:${i.normalized}`))];
    for (const key of keys) {
      const list = seen.get(key) ?? [];
      if (!list.includes(co.id)) list.push(co.id);
      seen.set(key, list);
    }
  }
  return {
    companies, deals, activities, tasks,
    duplicates: [...seen].filter(([, v]) => v.length > 1).map(([key, companyIds]) => ({ key, companyIds })),
  };
}

export const CRM_TABLES = ['crm_companies', 'crm_contacts', 'crm_identities', 'crm_deals',
  'crm_activities', 'crm_tasks', 'crm_portal_access', 'crm_events'] as const;

export function crmCounts(q: Q): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of CRM_TABLES) out[t] = n(q(`SELECT COUNT(*) AS n FROM ${t}`)[0]?.n);
  return out;
}

export interface CrmHealth {
  mode: CrmStorageMode;
  counts: Record<string, number>;
  invariants: string[];
  duplicates: { key: string; companyIds: string[] }[];
  sourceProspects: number;
  storedCompanies: number;
  /** stored minus source; 0 is the dual-read goal, nonzero is reported, never hidden */
  countDiff: number;
  missingCompanyIds: string[];
  extraCompanyIds: string[];
  lastBackfillAt: number | null;
}

export function crmHealth(q: Q, mode: CrmStorageMode, sourceProspects: readonly unknown[]): CrmHealth {
  const state = readCrmState(q);
  const sourceIds = new Set(migrateProspects(sourceProspects as never[]).companies.map((c) => c.id));
  const storedIds = new Set(state.companies.map((c) => c.id));
  const last = q(`SELECT value FROM crm_meta WHERE key = 'lastBackfillAt'`)[0]?.value;
  return {
    mode,
    counts: crmCounts(q),
    invariants: crmInvariants(state),
    duplicates: state.duplicates,
    sourceProspects: sourceProspects.length,
    storedCompanies: state.companies.length,
    countDiff: state.companies.length - sourceProspects.length,
    missingCompanyIds: [...sourceIds].filter((id) => !storedIds.has(id)).slice(0, 50),
    extraCompanyIds: [...storedIds].filter((id) => !sourceIds.has(id)).slice(0, 50),
    lastBackfillAt: last === undefined ? null : Number(last),
  };
}

/**
 * Backfill / dual-write sync from the live prospect rows (synced snapshot +
 * manual prospects + card overlay, assembled by OfficeState). Idempotent:
 * re-running upserts the same deterministic ids. Stored CRM-only truth is
 * preserved across a backfill: activities, tasks, consent, a won stage and
 * a founding claim recorded through CRM/Stripe are never overwritten by a
 * prospect row that does not know about them yet.
 */
export function backfillCrm(q: Q, prospects: readonly unknown[], now: number): CrmHealth & { backfilledAt: number } {
  const graph = migrateProspects(prospects as never[]);
  const fresh = emptyState(graph);
  fresh.tasks = tasksFromDeals(graph);
  const existing = readCrmState(q);
  const existingDeal = new Map(existing.deals.map((d) => [d.id, d]));
  for (const d of fresh.deals) {
    const prev = existingDeal.get(d.id);
    if (prev?.founding) d.founding = true;
    if (prev?.stage === 'won' && d.stage !== 'won') d.stage = 'won';
  }
  const consentById = new Map(existing.companies.flatMap((c) =>
    c.contacts.flatMap((ct) => ct.identities.map((i) => [i.id, i] as const))));
  for (const co of fresh.companies) for (const ct of co.contacts) for (const i of ct.identities) {
    const prev = consentById.get(i.id);
    if (prev && prev.consent !== 'unknown') i.consent = prev.consent;
    if (prev?.verified) i.verified = true;
  }
  fresh.activities = existing.activities;
  const taskIds = new Set(existing.tasks.map((t) => t.id));
  fresh.tasks = [...existing.tasks, ...fresh.tasks.filter((t) => !taskIds.has(t.id))];
  upsertCrmState(q, fresh, now);
  q(`INSERT INTO crm_meta (key, value, updated_at) VALUES ('lastBackfillAt', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`, String(now), now);
  return { ...crmHealth(q, 'dual', prospects), backfilledAt: now };
}

// ---------- idempotent external events ----------

export const hasCrmEvent = (q: Q, eventId: string): boolean =>
  q(`SELECT event_id FROM crm_events WHERE event_id = ?`, eventId).length > 0;

/** True when this call recorded the event (first sight), false on replay. */
export function recordCrmEvent(q: Q, eventId: string, source: string, type: string,
  companyId: string | null, now: number): boolean {
  return q(`INSERT OR IGNORE INTO crm_events (event_id, source, type, company_id, received_at)
            VALUES (?, ?, ?, ?, ?) RETURNING event_id`, eventId, source, type, companyId, now).length > 0;
}

// ---------- Stripe webhook ----------

const enc = new TextEncoder();
async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Stripe-Signature verification: HMAC SHA-256 over "<t>.<raw body>",
 * constant-time compare against every v1 candidate, timestamp tolerance
 * (default 300s, Stripe's own default) so a captured header cannot be
 * replayed later. The secret is used in flight only.
 */
export async function verifyStripeSignature(rawBody: string, header: string | null,
  secret: string, nowMs: number, toleranceS = 300): Promise<boolean> {
  if (!header || !secret) return false;
  let t: string | null = null;
  const candidates: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1' && /^[0-9a-f]{64}$/i.test(v)) candidates.push(v.toLowerCase());
  }
  if (!t || !candidates.length || !/^\d+$/.test(t)) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - Number(t)) > toleranceS) return false;
  const expected = await hmacHex(secret, `${t}.${rawBody}`);
  let ok = false;
  for (const c of candidates) if (await safeEqual(c, expected)) ok = true;
  return ok;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const num = (v: unknown): number | undefined =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined);

/** Map a verified Stripe event body onto the CRM StripeEvent shape.
 *  Unknown shapes return null; nothing is invented from missing fields. */
export function parseStripeEvent(raw: string): StripeEvent | null {
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
  const id = str(body.id), type = str(body.type);
  if (!id || !type) return null;
  const obj = ((body.data as Record<string, unknown> | undefined)?.object ?? {}) as Record<string, unknown>;
  const meta = (obj.metadata ?? {}) as Record<string, unknown>;
  const details = (obj.customer_details ?? obj.billing_details ?? {}) as Record<string, unknown>;
  const created = num(body.created);
  return {
    id, type,
    at: new Date(created ? created * 1000 : Date.now()).toISOString(),
    companyId: str(meta.companyId) ?? str(meta.company_id) ?? str(meta.crm_company_id),
    email: str(obj.customer_email) ?? str(details.email) ?? str(meta.email),
    amountCents: num(obj.amount_paid) ?? num(obj.amount_total) ?? num(obj.amount_received) ?? num(obj.amount),
    currency: str(obj.currency),
    founding: meta.founding === 'true' || meta.founding_spot === 'true',
    invoiceNumber: str(obj.number),
  };
}

export interface StripeWebhookResult {
  received: true; duplicate: boolean; matched: boolean; companyId: string | null; alert: string | null;
}

/** Apply a verified event once. Replay of the same event id is a no-op
 *  answered as duplicate; an unmatched event is still recorded so Stripe
 *  retries stop, and it is reported unmatched rather than dropped silently. */
export function applyStripeWebhook(q: Q, ev: StripeEvent, now: number): StripeWebhookResult {
  if (hasCrmEvent(q, ev.id)) {
    const row = q(`SELECT company_id FROM crm_events WHERE event_id = ?`, ev.id)[0];
    return { received: true, duplicate: true, matched: row?.company_id != null, companyId: s(row?.company_id), alert: null };
  }
  const result = applyStripeEvent(readCrmState(q), ev);
  if (result.matched && !result.duplicate) upsertCrmState(q, result.state, now);
  recordCrmEvent(q, ev.id, 'stripe', ev.type, result.companyId, now);
  return { received: true, duplicate: result.duplicate, matched: result.matched, companyId: result.companyId, alert: result.alert };
}

// ---------- client portal access ----------

/** 256-bit server-issued token. Returned to the authenticated session once;
 *  only its SHA-256 hash is stored. */
export function generatePortalToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return b64url(b.buffer);
}

export interface PortalIssue { id: string; companyId: string; token: string; expiresAt: string }

export async function issuePortalAccess(q: Q, companyId: string, nowMs: number, days = 30): Promise<PortalIssue | null> {
  if (!q(`SELECT id FROM crm_companies WHERE id = ?`, companyId).length) return null;
  const token = generatePortalToken();
  const hash = await sha256Hex(token);
  const id = `portal-${hash.slice(0, 16)}`;
  const expiresAt = new Date(nowMs + Math.min(90, Math.max(1, days)) * 86_400_000).toISOString();
  q(`INSERT INTO crm_portal_access (id, company_id, token_hash, created_at, expires_at, revoked_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
    id, companyId, hash, new Date(nowMs).toISOString(), expiresAt);
  return { id, companyId, token, expiresAt };
}

export function revokePortalAccess(q: Q, id: string, nowMs: number): boolean {
  const before = q(`SELECT id FROM crm_portal_access WHERE id = ? AND revoked_at IS NULL`, id).length;
  if (!before) return false;
  q(`UPDATE crm_portal_access SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`,
    new Date(nowMs).toISOString(), id);
  return true;
}

/** Metadata for Marco's session. Hashes never leave the store. */
export function listPortalAccess(q: Q, nowMs: number) {
  const nowIso = new Date(nowMs).toISOString();
  return q(`SELECT id, company_id, created_at, expires_at, revoked_at FROM crm_portal_access ORDER BY created_at DESC LIMIT 100`)
    .map((r) => ({
      id: String(r.id), companyId: String(r.company_id), createdAt: String(r.created_at),
      expiresAt: String(r.expires_at), revokedAt: s(r.revoked_at),
      active: r.revoked_at === null && String(r.expires_at) > nowIso,
    }));
}

/**
 * Public portal read: exactly one company's summary, or null for an
 * unknown / expired / revoked token (one generic answer, no oracle).
 * No other company, no contact handles, no internal notes.
 */
export async function portalSummary(q: Q, token: string, nowMs: number) {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  const hash = await sha256Hex(token);
  const row = q(`SELECT company_id, expires_at, revoked_at FROM crm_portal_access WHERE token_hash = ?`, hash)[0];
  if (!row || row.revoked_at !== null || String(row.expires_at) <= new Date(nowMs).toISOString()) return null;
  const companyId = String(row.company_id);
  const state = readCrmState(q);
  const company = state.companies.find((c) => c.id === companyId);
  if (!company) return null;
  const deal = state.deals.find((d) => d.companyId === companyId);
  const payments = state.activities.filter((a) => a.companyId === companyId && a.kind === 'payment');
  const paidCents = payments.reduce((sum, a) => {
    const m = a.summary.match(/\$(\d+\.\d{2})/);
    return sum + (m ? Math.round(parseFloat(m[1]) * 100) : 0);
  }, 0);
  return {
    company: { id: company.id, name: company.name, area: company.area },
    stage: deal?.stage ?? null,
    founding: !!deal?.founding,
    nextStep: deal?.nextStep ?? null,
    nextStepDue: deal?.nextStepDue ?? null,
    money: { paidCents, payments: payments.length },
    timeline: state.activities.filter((a) => a.companyId === companyId)
      .slice(-10).reverse()
      .map((a) => ({ at: a.at, kind: a.kind, summary: a.summary.replace(/ \[(reply-signal|stripe-event):[^\]]+\]$/, '') })),
    openTasks: state.tasks.filter((t) => t.companyId === companyId && !t.done)
      .map((t) => ({ title: t.title, due: t.due })),
    expiresAt: String(row.expires_at),
  };
}

// ---------- Signal Room storage ----------

export const isSignalMember = (v: unknown): v is MemberId =>
  SIGNAL_MEMBERS.some((m) => m.id === v);

export interface SignalAttachmentIn { name: string; sizeKb: number }
export interface SignalMessageOut {
  id: string; clientId: string; from: MemberId; body: string; at: number; pinned: boolean;
  attachments: { id: string; name: string; kind: string; sizeKb: number; storageKey: string | null; storageStatus: string }[];
  receipts: Record<MemberId, Receipt>;
}

function signalMessageOut(q: Q, r: Record<string, unknown>): SignalMessageOut {
  const receipts = Object.fromEntries(SIGNAL_MEMBERS.map((m) => [m.id, 'delivered'])) as Record<MemberId, Receipt>;
  for (const row of q(`SELECT member_id, state FROM signal_receipts WHERE message_id = ?`, String(r.id))) {
    if (isSignalMember(row.member_id)) receipts[row.member_id] = String(row.state) as Receipt;
  }
  return {
    id: String(r.id), clientId: String(r.client_id), from: String(r.from_member) as MemberId,
    body: String(r.body), at: n(r.created_at), pinned: n(r.pinned) === 1,
    attachments: q(`SELECT id, name, kind, size_kb, storage_key, storage_status FROM signal_attachments WHERE message_id = ? ORDER BY id`, String(r.id))
      .map((a) => ({
        id: String(a.id), name: String(a.name), kind: String(a.kind), sizeKb: n(a.size_kb),
        storageKey: s(a.storage_key), storageStatus: String(a.storage_status),
      })),
    receipts,
  };
}

export function listSignalMessages(q: Q, limit = 200): SignalMessageOut[] {
  const rows = q(`SELECT id, client_id, from_member, body, pinned, created_at FROM signal_messages
                  ORDER BY created_at DESC, id DESC LIMIT ?`, Math.min(500, Math.max(1, limit)));
  return rows.reverse().map((r) => signalMessageOut(q, r));
}

export type SignalPostResult =
  | { ok: true; message: SignalMessageOut; duplicate: boolean }
  | { ok: false; error: string; conflict?: boolean };

/**
 * Post once per clientId: a retry returns the first message, the same
 * clientId with different content is a conflict. Attachments are metadata
 * validated (name, 10 MB cap) and stored as metadata only; with no KV/R2
 * binding the row says blocked-no-storage and storage_key stays NULL.
 */
export function postSignalMessage(q: Q, input: {
  clientId: string; from: MemberId; body: string; attachments?: SignalAttachmentIn[];
}, now: number, attachmentStorageConfigured: boolean): SignalPostResult {
  const body = input.body.trim().slice(0, 2000);
  let attachments;
  try {
    attachments = (input.attachments ?? []).slice(0, 10).map((a) => validateAttachment(a.name, a.sizeKb));
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'bad attachment' };
  }
  if (!body && !attachments.length) return { ok: false, error: 'empty message' };
  const prev = q(`SELECT id, client_id, from_member, body, pinned, created_at FROM signal_messages WHERE client_id = ?`, input.clientId)[0];
  if (prev) {
    const same = prev.from_member === input.from && prev.body === body;
    return same
      ? { ok: true, message: signalMessageOut(q, prev), duplicate: true }
      : { ok: false, error: 'clientId already used for a different message', conflict: true };
  }
  const id = `sig-${input.clientId}`;
  q(`INSERT INTO signal_messages (id, client_id, from_member, body, pinned, created_at) VALUES (?, ?, ?, ?, 0, ?)`,
    id, input.clientId, input.from, body, now);
  for (const m of SIGNAL_MEMBERS) {
    q(`INSERT INTO signal_receipts (message_id, member_id, state, updated_at) VALUES (?, ?, ?, ?)`,
      id, m.id, m.id === input.from ? 'read' : 'delivered', now);
  }
  attachments.forEach((a, i) => {
    q(`INSERT INTO signal_attachments (id, message_id, name, kind, size_kb, storage_key, storage_status, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
      `${id}-att-${i + 1}`, id, a.name, a.kind, a.sizeKb,
      attachmentStorageConfigured ? 'pending-upload' : 'blocked-no-storage', now);
  });
  const row = q(`SELECT id, client_id, from_member, body, pinned, created_at FROM signal_messages WHERE id = ?`, id)[0];
  return { ok: true, message: signalMessageOut(q, row), duplicate: false };
}

/** Mark everything addressed to a member read (or one message). Idempotent. */
export function markSignalRead(q: Q, member: MemberId, now: number, messageId?: string): { unread: number } {
  if (messageId) {
    q(`UPDATE signal_receipts SET state = 'read', updated_at = ?
       WHERE member_id = ? AND message_id = ? AND state != 'read'
         AND message_id IN (SELECT id FROM signal_messages WHERE from_member != ?)`,
      now, member, messageId, member);
  } else {
    q(`UPDATE signal_receipts SET state = 'read', updated_at = ?
       WHERE member_id = ? AND state != 'read'
         AND message_id IN (SELECT id FROM signal_messages WHERE from_member != ?)`,
      now, member, member);
  }
  const unread = n(q(`SELECT COUNT(*) AS n FROM signal_receipts r
    JOIN signal_messages m ON m.id = r.message_id
    WHERE r.member_id = ? AND r.state != 'read' AND m.from_member != ?`, member, member)[0]?.n);
  return { unread };
}

export function setSignalPin(q: Q, messageId: string, pinned: boolean | undefined, now: number): SignalMessageOut | null {
  const row = q(`SELECT id, client_id, from_member, body, pinned, created_at FROM signal_messages WHERE id = ?`, messageId)[0];
  if (!row) return null;
  const next = pinned === undefined ? n(row.pinned) !== 1 : pinned;
  q(`UPDATE signal_messages SET pinned = ? WHERE id = ?`, next ? 1 : 0, messageId);
  void now;
  return signalMessageOut(q, { ...row, pinned: next ? 1 : 0 });
}

export interface SignalAttachmentRecord {
  id: string; messageId: string; name: string; kind: string;
  sizeKb: number; storageKey: string | null; storageStatus: string;
}

export function getSignalAttachment(q: Q, attachmentId: string): SignalAttachmentRecord | null {
  const row = q(
    `SELECT id, message_id, name, kind, size_kb, storage_key, storage_status FROM signal_attachments WHERE id = ?`,
    attachmentId,
  )[0];
  if (!row) return null;
  return {
    id: String(row.id), messageId: String(row.message_id), name: String(row.name),
    kind: String(row.kind), sizeKb: n(row.size_kb),
    storageKey: s(row.storage_key), storageStatus: String(row.storage_status),
  };
}

export function signalCounts(q: Q): { messages: number; pinned: number; attachments: number; attachmentsBlocked: number } {
  return {
    messages: n(q(`SELECT COUNT(*) AS n FROM signal_messages`)[0]?.n),
    pinned: n(q(`SELECT COUNT(*) AS n FROM signal_messages WHERE pinned = 1`)[0]?.n),
    attachments: n(q(`SELECT COUNT(*) AS n FROM signal_attachments`)[0]?.n),
    attachmentsBlocked: n(q(`SELECT COUNT(*) AS n FROM signal_attachments WHERE storage_status = 'blocked-no-storage'`)[0]?.n),
  };
}

// ---------- activation readiness (booleans/counts only, never values) ----------

export interface ActivationInput {
  kvConfigured: boolean;
  signalKvConfigured: boolean;
  signalR2Configured: boolean;
  botTokensConfigured: number;
  botTokensTotal: number;
  requireBotTokens: boolean;
  stripeWebhookConfigured: boolean;
  crmMode: CrmStorageMode;
  crmCounts: Record<string, number>;
  signal: { messages: number; pinned: number; attachments: number; attachmentsBlocked: number };
  runnerLastHeartbeatAt: number | null;
}

export function activationReadiness(input: ActivationInput) {
  return {
    kvConfigured: input.kvConfigured,
    signalAttachmentsKvConfigured: input.signalKvConfigured,
    signalAttachmentsR2Configured: input.signalR2Configured,
    signalAttachmentStorage: input.signalR2Configured ? 'r2' : input.signalKvConfigured ? 'kv' : 'blocked',
    botTokensConfigured: input.botTokensConfigured,
    botTokensTotal: input.botTokensTotal,
    requireBotTokens: input.requireBotTokens,
    stripeWebhookConfigured: input.stripeWebhookConfigured,
    crmStorage: { mode: input.crmMode, counts: input.crmCounts },
    signalStorage: input.signal,
    runner: { lastHeartbeatAt: input.runnerLastHeartbeatAt },
  };
}
