// 3.0.2: the research queue. When Marco adds a prospect himself, a job is queued
// here and an agent (token API) claims it, researches the business, and completes
// it with a brief body that lands in dashboard_body like any synced brief.
// Pure types, transitions and body validation, shared by page, Worker and tests.
// The SQL lives in worker/research-store.ts; a sync never touches either table.
import { BODY_MAX_CHARS, cleanAllowed, sanitizeBody } from './dashboard-sanitize.ts';
import { cleanText, type Result } from './dashboard-model.ts';
import { isNoteKey } from './item-note.ts';

export const RESEARCH_STATUSES = ['pending', 'researching', 'done', 'failed'] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];

export interface ResearchJob {
  id: number;
  /** Item the job researches, e.g. "prospect:lake-nona-clean-co". */
  itemKey: string;
  /** Display name at enqueue time, so the queue reads well without a snapshot join. */
  name: string;
  status: ResearchStatus;
  /** Why it failed (cleaned, short), null unless status is failed. */
  error: string | null;
  createdAt: number;
  claimedAt: number | null;
  completedAt: number | null;
}

/** The only moves a job can make. Done and failed are final; re-research is a new job. */
export const RESEARCH_TRANSITIONS: Record<ResearchStatus, readonly ResearchStatus[]> = {
  pending: ['researching'],
  researching: ['done', 'failed'],
  done: [],
  failed: [],
};

export const canTransition = (from: ResearchStatus, to: ResearchStatus): boolean =>
  RESEARCH_TRANSITIONS[from].includes(to);

/**
 * Apply a transition to a job, purely. Timestamps follow the move: claiming sets
 * claimedAt, finishing sets completedAt, failing records the cleaned error and
 * completing clears it. The store guards the same moves in SQL, so a race between
 * two agents cannot apply a move twice.
 */
export function transition(job: ResearchJob, to: ResearchStatus, now: number, error?: unknown): Result<ResearchJob> {
  if (!canTransition(job.status, to)) return { ok: false, error: `a ${job.status} job cannot become ${to}` };
  if (to === 'researching') return { ok: true, value: { ...job, status: to, claimedAt: now, error: null } };
  if (to === 'done') return { ok: true, value: { ...job, status: to, completedAt: now, error: null } };
  return { ok: true, value: { ...job, status: to, completedAt: now, error: cleanResearchError(error) } };
}

export const RESEARCH_ERROR_MAX = 300;
/** A failure reason safe to store and show: one line, no links/emails/phones, short. */
export const cleanResearchError = (raw: unknown): string => cleanText(raw, RESEARCH_ERROR_MAX) ?? 'Research failed';

/** Validate an enqueue body { itemKey, name }. Manual-prospect wiring builds this itself. */
export function parseResearchEnqueue(raw: unknown): Result<{ itemKey: string; name: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (!isNoteKey(r.itemKey)) return { ok: false, error: 'itemKey must be prospect:, project: or comm: plus an id' };
  if (typeof r.name !== 'string' || r.name.length > 160) return { ok: false, error: 'name is required' };
  const name = cleanText(r.name, 80);
  if (!name) return { ok: false, error: 'name is required' };
  return { ok: true, value: { itemKey: r.itemKey, name } };
}

/** What a completed job hands back: one detail body, shaped like a synced ItemBody. */
export interface ResearchBody {
  title: string;
  source: string;
  text: string;
  links: string[];
}

/**
 * Validate a complete body { title?, source?, text, links? }. The text is sanitized
 * exactly like a synced brief (secrets, emails, phones and private links stripped;
 * only allowed https links survive), so an agent cannot slip private details into
 * the drawer. Title falls back to the job's name; source defaults to the queue.
 */
export function parseResearchComplete(raw: unknown, fallbackTitle: string): Result<ResearchBody> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (typeof r.text !== 'string' || !r.text.trim()) return { ok: false, error: 'text is required' };
  if (r.text.length > BODY_MAX_CHARS * 2) return { ok: false, error: `text is too long (max ${BODY_MAX_CHARS} characters)` };
  const links = cleanAllowed(r.links);
  const text = sanitizeBody(r.text, links, BODY_MAX_CHARS);
  if (!text) return { ok: false, error: 'text is required' };
  return {
    ok: true,
    value: {
      title: cleanText(r.title, 120) ?? cleanText(fallbackTitle, 120) ?? 'Research',
      source: cleanText(r.source, 100) ?? 'Agent research',
      text,
      links,
    },
  };
}

/** Validate a fail body { error? }. The reason is optional; a default is stored. */
export function parseResearchFail(raw: unknown): Result<{ error: string }> {
  if (raw === undefined || raw === null) return { ok: true, value: { error: cleanResearchError(null) } };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (r.error !== undefined && typeof r.error !== 'string') return { ok: false, error: 'error must be a string' };
  return { ok: true, value: { error: cleanResearchError(r.error) } };
}
