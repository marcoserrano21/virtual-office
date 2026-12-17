// 3.0.2: the research queue's SQL. Additive table, sync never touches it.
// Pure SQL like tap-store, so scripts/test-note-research.mjs runs the same
// statements against node:sqlite that the Durable Object runs. Transitions are
// guarded in SQL (WHERE status = ...), so two agents racing one job cannot both
// claim or finish it; the pure rules live in src/research.ts.
import { cleanResearchError, type ResearchJob, type ResearchStatus } from '../src/research';
import type { Q } from './tap-store';

export type { ResearchJob, ResearchStatus };

export function ensureResearchSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS research_job (
    id INTEGER PRIMARY KEY AUTOINCREMENT, item_key TEXT NOT NULL, name TEXT NOT NULL,
    status TEXT NOT NULL, error TEXT, created_at INTEGER NOT NULL,
    claimed_at INTEGER, completed_at INTEGER)`);
  q(`CREATE INDEX IF NOT EXISTS research_job_queue ON research_job (status, created_at, id)`);
  q(`CREATE INDEX IF NOT EXISTS research_job_item ON research_job (item_key, id)`);
}

const COLS = 'id, item_key, name, status, error, created_at, claimed_at, completed_at';
type Row = { id: number; item_key: string; name: string; status: string; error: string | null; created_at: number; claimed_at: number | null; completed_at: number | null };
const toJob = (r: Row): ResearchJob => ({
  id: Number(r.id), itemKey: r.item_key, name: r.name, status: r.status as ResearchStatus,
  error: r.error, createdAt: Number(r.created_at),
  claimedAt: r.claimed_at === null ? null : Number(r.claimed_at),
  completedAt: r.completed_at === null ? null : Number(r.completed_at),
});

/**
 * Queue research for an item. If a job for it is already pending or researching,
 * that job comes back with created: false instead of a duplicate, so a retried
 * manual-prospect create cannot queue the same business twice. A done or failed
 * job does not block a fresh one (re-research).
 */
export function enqueueResearch(q: Q, itemKey: string, name: string, now: number): { job: ResearchJob; created: boolean } {
  const open = (q(`SELECT ${COLS} FROM research_job WHERE item_key = ? AND status IN ('pending', 'researching') ORDER BY id DESC LIMIT 1`, itemKey) as Row[])[0];
  if (open) return { job: toJob(open), created: false };
  const id = Number(q(`INSERT INTO research_job (item_key, name, status, error, created_at, claimed_at, completed_at)
    VALUES (?, ?, 'pending', NULL, ?, NULL, NULL) RETURNING id`, itemKey, name, now)[0].id);
  return { job: { id, itemKey, name, status: 'pending', error: null, createdAt: now, claimedAt: null, completedAt: null }, created: true };
}

export const getResearchJob = (q: Q, id: number): ResearchJob | null => {
  const r = (q(`SELECT ${COLS} FROM research_job WHERE id = ?`, id) as Row[])[0];
  return r ? toJob(r) : null;
};

/** The open queue, oldest first: pending and researching jobs only. */
export function readResearchQueue(q: Q, limit = 100): ResearchJob[] {
  const cap = Math.min(500, Math.max(1, Math.floor(limit) || 100));
  return (q(`SELECT ${COLS} FROM research_job WHERE status IN ('pending', 'researching') ORDER BY created_at, id LIMIT ?`, cap) as Row[]).map(toJob);
}

/**
 * Claim one pending job (pending -> researching). Null when the job is missing or
 * no longer pending; getResearchJob tells those apart for a 404 vs 409 answer.
 */
export function claimResearch(q: Q, id: number, now: number): ResearchJob | null {
  const r = (q(`UPDATE research_job SET status = 'researching', claimed_at = ?, error = NULL
    WHERE id = ? AND status = 'pending' RETURNING ${COLS}`, now, id) as Row[])[0];
  return r ? toJob(r) : null;
}

/** Claim the oldest pending job in one statement, or null when the queue is empty. */
export function claimNextResearch(q: Q, now: number): ResearchJob | null {
  const r = (q(`UPDATE research_job SET status = 'researching', claimed_at = ?, error = NULL
    WHERE id = (SELECT id FROM research_job WHERE status = 'pending' ORDER BY created_at, id LIMIT 1)
    RETURNING ${COLS}`, now) as Row[])[0];
  return r ? toJob(r) : null;
}

/**
 * Finish a claimed job (researching -> done). Only the job row changes here; the
 * brief body is the caller's dashboard_body write, in the same transaction.
 * Null when the job is missing or not researching.
 */
export function completeResearch(q: Q, id: number, now: number): ResearchJob | null {
  const r = (q(`UPDATE research_job SET status = 'done', completed_at = ?, error = NULL
    WHERE id = ? AND status = 'researching' RETURNING ${COLS}`, now, id) as Row[])[0];
  return r ? toJob(r) : null;
}

/** Fail a claimed job (researching -> failed) with a cleaned reason. Null as above. */
export function failResearch(q: Q, id: number, error: unknown, now: number): ResearchJob | null {
  const r = (q(`UPDATE research_job SET status = 'failed', completed_at = ?, error = ?
    WHERE id = ? AND status = 'researching' RETURNING ${COLS}`, now, cleanResearchError(error), id) as Row[])[0];
  return r ? toJob(r) : null;
}

/** The newest job for one item, whatever its status, or null when never queued. */
export const latestResearch = (q: Q, itemKey: string): ResearchJob | null => {
  const r = (q(`SELECT ${COLS} FROM research_job WHERE item_key = ? ORDER BY id DESC LIMIT 1`, itemKey) as Row[])[0];
  return r ? toJob(r) : null;
};

/**
 * The dashboard response shape: the newest job per item key, only for items that
 * have one, so the drawer can say queued / researching / done / failed. Keys are
 * deduped and read in chunks (each key binds twice, hence the smaller chunk).
 */
export function latestResearchByKeys(q: Q, keys: readonly string[]): Record<string, ResearchJob> {
  const want = [...new Set(keys)];
  const out: Record<string, ResearchJob> = {};
  for (let i = 0; i < want.length; i += 200) {
    const chunk = want.slice(i, i + 200);
    const marks = chunk.map(() => '?').join(', ');
    const rows = q(`SELECT ${COLS} FROM research_job
      WHERE item_key IN (${marks})
        AND id IN (SELECT MAX(id) FROM research_job WHERE item_key IN (${marks}) GROUP BY item_key)`,
      ...chunk, ...chunk) as Row[];
    for (const r of rows) out[r.item_key] = toJob(r);
  }
  return out;
}

/** Permanent item delete: every job for the item goes, like its taps and body. Returns rows removed. */
export const deleteResearchForItem = (q: Q, itemKey: string): number =>
  q(`DELETE FROM research_job WHERE item_key = ? RETURNING id`, itemKey).length;
