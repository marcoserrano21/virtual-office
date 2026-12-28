// Durable Object SQLite storage + HMAC SHA-256 verification for Applications queue.
// Pure SQL through `q` (same shape as tap-store / crm-store) so node:sqlite unit tests
// run the exact statements the Durable Object runs. Never logs secrets or raw bodies.

import {
  DUPLICATE_WINDOW_MS,
  isApplicationStatus,
  normalizeEmail,
  normalizePhoneDigits,
  type ApplicationIntakeInput,
  type ApplicationRecord,
  type ApplicationStatus,
} from '../src/applications';
import { safeEqual } from './crypto';
import type { Q } from './tap-store';

export const APPLICATIONS_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS applications (
    id TEXT PRIMARY KEY,
    received_at INTEGER NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    email_norm TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone_norm TEXT NOT NULL,
    business TEXT NOT NULL DEFAULT '',
    answers_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    duplicate_of TEXT,
    notes TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS applications_received_at ON applications (received_at DESC)`,
  `CREATE INDEX IF NOT EXISTS applications_email_norm ON applications (email_norm, received_at)`,
  `CREATE INDEX IF NOT EXISTS applications_phone_norm ON applications (phone_norm, received_at)`,
] as const;

export function ensureApplicationsSchema(q: Q): void {
  for (const sql of APPLICATIONS_SCHEMA_SQL) q(sql);
}

const enc = new TextEncoder();

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verify `x-apply-signature: t=<unixSec>,v1=<hex>` over `<t>.<rawBody>`.
 * Enforces timestamp tolerance (default 300s) and constant-time compare.
 */
export async function verifyApplicationSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowMs: number,
  toleranceS = 300,
): Promise<boolean> {
  if (!header || !secret) return false;
  let ts: string | null = null;
  const candidates: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't') ts = v;
    else if (k === 'v1' && /^[a-f0-9]{64}$/i.test(v)) candidates.push(v.toLowerCase());
  }
  if (!ts || !/^\d+$/.test(ts) || candidates.length === 0) return false;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - tsNum) > toleranceS) return false;

  const expected = await hmacSha256Hex(secret, `${ts}.${rawBody}`);
  for (const c of candidates) {
    if (await safeEqual(expected, c)) return true;
  }
  return false;
}

function rowToRecord(r: Record<string, unknown>): ApplicationRecord {
  const rawStatus = String(r.status ?? 'new');
  return {
    id: String(r.id),
    receivedAt: Number(r.received_at ?? 0),
    name: String(r.name ?? ''),
    email: String(r.email ?? ''),
    phone: String(r.phone ?? ''),
    business: String(r.business ?? ''),
    answersJson: String(r.answers_json ?? '{}'),
    status: isApplicationStatus(rawStatus) ? rawStatus : 'new',
    duplicateOf: r.duplicate_of === null || r.duplicate_of === undefined ? null : String(r.duplicate_of),
    notes: String(r.notes ?? ''),
    updatedAt: Number(r.updated_at ?? 0),
  };
}

/**
 * Find an existing Application matching the same normalized email OR phone
 * within the trailing 90-day window. Returns the oldest matching id or null.
 */
export function findDuplicateApplication(
  q: Q,
  emailNorm: string,
  phoneNorm: string,
  nowMs: number,
  excludeId?: string,
): string | null {
  const cutoff = nowMs - DUPLICATE_WINDOW_MS;
  const rows = q(
    `SELECT id FROM applications
     WHERE received_at >= ?
       AND (email_norm = ? OR phone_norm = ?)
       AND (? IS NULL OR id != ?)
     ORDER BY received_at ASC, id ASC
     LIMIT 1`,
    cutoff,
    emailNorm,
    phoneNorm,
    excludeId ?? null,
    excludeId ?? null,
  );
  return rows[0]?.id ? String(rows[0].id) : null;
}

export interface IntakeResult {
  duplicate: boolean;
  record: ApplicationRecord;
}

/**
 * Insert an Application idempotently by `input.id`.
 * If a different Application shares email or phone within 90 days, sets `duplicate_of`.
 */
export function insertApplication(
  q: Q,
  input: ApplicationIntakeInput,
  nowMs: number,
): IntakeResult {
  const existing = q(
    `SELECT id, received_at, name, email, phone, business, answers_json, status, duplicate_of, notes, updated_at
     FROM applications WHERE id = ?`,
    input.id,
  );
  if (existing[0]) {
    return { duplicate: true, record: rowToRecord(existing[0]) };
  }

  const emailNorm = normalizeEmail(input.contact.email);
  const phoneNorm = normalizePhoneDigits(input.contact.phone);
  const duplicateOf = findDuplicateApplication(q, emailNorm, phoneNorm, nowMs, input.id);
  const answersJson = JSON.stringify({
    submittedAt: input.submittedAt,
    contact: input.contact,
    answers: input.answers,
    social: input.social,
  });

  q(
    `INSERT INTO applications
      (id, received_at, name, email, email_norm, phone, phone_norm, business, answers_json, status, duplicate_of, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, '', ?)`,
    input.id,
    nowMs,
    input.contact.name,
    input.contact.email,
    emailNorm,
    input.contact.phone,
    phoneNorm,
    input.contact.business,
    answersJson,
    duplicateOf,
    nowMs,
  );

  const inserted = q(
    `SELECT id, received_at, name, email, phone, business, answers_json, status, duplicate_of, notes, updated_at
     FROM applications WHERE id = ?`,
    input.id,
  );
  return { duplicate: false, record: rowToRecord(inserted[0]) };
}

export function listApplications(q: Q, limit = 200): ApplicationRecord[] {
  const cap = Math.max(1, Math.min(500, Math.floor(limit)));
  return q(
    `SELECT id, received_at, name, email, phone, business, answers_json, status, duplicate_of, notes, updated_at
     FROM applications
     ORDER BY received_at DESC, id DESC
     LIMIT ?`,
    cap,
  ).map(rowToRecord);
}

export function getApplication(q: Q, id: string): ApplicationRecord | null {
  const rows = q(
    `SELECT id, received_at, name, email, phone, business, answers_json, status, duplicate_of, notes, updated_at
     FROM applications WHERE id = ?`,
    id,
  );
  return rows[0] ? rowToRecord(rows[0]) : null;
}

export function updateApplicationReview(
  q: Q,
  id: string,
  patch: { status?: ApplicationStatus; notes?: string },
  nowMs: number,
): ApplicationRecord | null {
  const cur = getApplication(q, id);
  if (!cur) return null;
  const nextStatus = patch.status !== undefined && isApplicationStatus(patch.status) ? patch.status : cur.status;
  const nextNotes = patch.notes !== undefined ? patch.notes.slice(0, 2000) : cur.notes;
  q(
    `UPDATE applications SET status = ?, notes = ?, updated_at = ? WHERE id = ?`,
    nextStatus,
    nextNotes,
    nowMs,
    id,
  );
  return getApplication(q, id);
}

export function applicationsCounts(q: Q): Record<string, number> {
  const out: Record<string, number> = {
    total: 0,
    new: 0,
    reviewing: 0,
    fit: 0,
    maybe: 0,
    'no-fit': 0,
    partner: 0,
    approved: 0,
    duplicates: 0,
  };
  const rows = q(`SELECT status, duplicate_of FROM applications`);
  for (const r of rows) {
    out.total += 1;
    const st = String(r.status ?? 'new');
    if (st in out) out[st] += 1;
    if (r.duplicate_of !== null && r.duplicate_of !== undefined && String(r.duplicate_of)) {
      out.duplicates += 1;
    }
  }
  return out;
}
