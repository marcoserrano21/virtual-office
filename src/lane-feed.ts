// Live Ops lane feed: the write contract lanes use to report real work.
// Pure validation, no DOM/storage, so the Worker, dashboard, CLI tests and
// node scripts all share one schema. Honesty rules enforced here:
// - updatedAt is stamped by the server, never taken from the client, so a
//   lane cannot fake freshness. Receipt time may be reported but not future.
// - Links are https (or same-site paths) only, no credentials, no javascript:.
// - Every text field is capped and stripped of control characters.
export const LANE_IDS = ['iggy', 'lane1', 'lane2', 'lane3', 'lane4', 'lane5', 'lane6', 'lane7'] as const;
export type LaneId = (typeof LANE_IDS)[number];
export type LaneFeedStatus = 'working' | 'waiting' | 'blocked' | 'idle';
export const LANE_FEED_STATUSES: LaneFeedStatus[] = ['working', 'waiting', 'blocked', 'idle'];

export interface LaneFeedLink { label: string; href?: string }
export interface LaneFeedEntry {
  id: LaneId;
  task: string;
  status: LaneFeedStatus;
  /** Server-stamped on write. */
  updatedAt: number;
  receipt?: LaneFeedLink & { at?: number };
  preview?: LaneFeedLink;
  nextGate: string;
  skills: string[];
  rules: string[];
  checklist: string;
}
export type LaneFeedInput = Omit<LaneFeedEntry, 'updatedAt'>;

export const LANE_DEFS: { id: LaneId; lane: string; name: string; skill: string; checklist: string }[] = [
  { id: 'iggy', lane: 'Iggy', name: 'CEO desk', skill: 'serrano-master', checklist: 'Master, gate slice' },
  { id: 'lane1', lane: 'Lane 1', name: 'Prospect Research', skill: 'serrano-prospect-research', checklist: 'Lane 1 slice' },
  { id: 'lane2', lane: 'Lane 2', name: 'Demo Builder', skill: 'serrano-spec-demo-builder', checklist: 'Lane 2 slice' },
  { id: 'lane3', lane: 'Lane 3', name: 'Outreach Drafts', skill: 'serrano-outreach-drafts', checklist: 'Lane 3 slice' },
  { id: 'lane4', lane: 'Lane 4', name: 'Proposals', skill: 'serrano-proposals', checklist: 'Lane 4 slice' },
  { id: 'lane5', lane: 'Lane 5', name: 'Content', skill: 'serrano-portfolio-content', checklist: 'Lane 5 slice' },
  { id: 'lane6', lane: 'Lane 6', name: 'Ops and QA', skill: 'serrano-ops-qa', checklist: 'Lane 6 slice' },
  { id: 'lane7', lane: 'Lane 7', name: 'Sender', skill: 'serrano-sender-publisher', checklist: 'Lane 7 slice' },
];

const clean = (raw: unknown, max: number): string | null => {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > max) return null;
  return s;
};
const cleanList = (raw: unknown, maxItems: number, maxLen: number): string[] | null => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > maxItems) return null;
  const out: string[] = [];
  for (const item of raw) { const s = clean(item, maxLen); if (!s) return null; if (!out.includes(s)) out.push(s); }
  return out;
};
/** https URL or same-site path only. No credentials, no other schemes. */
export function cleanLaneHref(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 500 || /\s/.test(raw)) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return u.toString();
  } catch { return null; }
}
function cleanLink(raw: unknown, now: number, withAt: boolean): (LaneFeedLink & { at?: number }) | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const label = clean(o.label, 80);
  if (!label) return null;
  const link: LaneFeedLink & { at?: number } = { label };
  if (o.href !== undefined) { const href = cleanLaneHref(o.href); if (!href) return null; link.href = href; }
  if (withAt && o.at !== undefined) {
    const at = typeof o.at === 'number' ? o.at : typeof o.at === 'string' ? Date.parse(o.at) : NaN;
    // A receipt cannot be from the future (5 min clock-skew grace).
    if (!Number.isFinite(at) || at > now + 5 * 60 * 1000 || at < now - 366 * 24 * 3600 * 1000) return null;
    link.at = Math.round(at);
  }
  return link;
}

export type LaneFeedResult = { ok: true; value: LaneFeedInput } | { ok: false; error: string };
export function parseLaneFeed(body: Record<string, unknown>, now: number): LaneFeedResult {
  const id = body.id ?? body.lane;
  if (typeof id !== 'string' || !(LANE_IDS as readonly string[]).includes(id)) return { ok: false, error: `id must be one of ${LANE_IDS.join(', ')}` };
  const status = body.status;
  if (typeof status !== 'string' || !(LANE_FEED_STATUSES as string[]).includes(status)) return { ok: false, error: `status must be one of ${LANE_FEED_STATUSES.join(', ')}` };
  const task = clean(body.task, 160);
  if (!task) return { ok: false, error: 'task is required, one line, 160 chars max' };
  const nextGate = clean(body.nextGate, 120);
  if (!nextGate) return { ok: false, error: 'nextGate is required, 120 chars max' };
  const checklist = clean(body.checklist, 120);
  if (!checklist) return { ok: false, error: 'checklist is required, 120 chars max' };
  const skills = cleanList(body.skills, 8, 60);
  if (!skills) return { ok: false, error: 'skills must be up to 8 short names' };
  const rules = cleanList(body.rules, 8, 80);
  if (!rules) return { ok: false, error: 'rules must be up to 8 short lines' };
  const receipt = cleanLink(body.receipt, now, true);
  if (receipt === null) return { ok: false, error: 'receipt needs a label, optional https href, optional past at' };
  const preview = cleanLink(body.preview, now, false);
  if (preview === null) return { ok: false, error: 'preview needs a label and optional https href' };
  const value: LaneFeedInput = { id: id as LaneId, task, status: status as LaneFeedStatus, nextGate, skills, rules, checklist };
  if (receipt) value.receipt = receipt;
  if (preview) value.preview = preview;
  return { ok: true, value };
}
