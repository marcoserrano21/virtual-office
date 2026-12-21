// 3.4.11: additive activity_log + activity_audit. Tombstone delete keeps the
// row and audit; dashboard reads exclude deleted entries everywhere.
import {
  ACTIVITY_STATUSES, ACTIVITY_TYPES, activityChangedFields, activitySummary,
  type ActivityAudit, type ActivityEntry, type ActivityInput, type ActivityStatus, type ActivityType,
} from '../src/activity-log';
import type { Q } from './tap-store';

export function ensureActivitySchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL, time TEXT, type TEXT NOT NULL, title TEXT NOT NULL,
    channel TEXT NOT NULL, related_key TEXT, related_label TEXT,
    link TEXT, preview_url TEXT, preview_note TEXT, status TEXT NOT NULL,
    response TEXT, details TEXT, test INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
  )`);
  q(`CREATE INDEX IF NOT EXISTS activity_log_date ON activity_log (deleted_at, date DESC, id DESC)`);
  q(`CREATE TABLE IF NOT EXISTS activity_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    activity_id INTEGER NOT NULL, action TEXT NOT NULL, summary TEXT NOT NULL, at INTEGER NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS activity_audit_entry ON activity_audit (activity_id, id DESC)`);
}

type Row = Record<string, unknown>;
const rowToEntry = (r: Row): ActivityEntry => ({
  id: Number(r.id), date: String(r.date), time: (r.time as string) ?? null,
  type: ((ACTIVITY_TYPES as readonly string[]).includes(String(r.type)) ? r.type : 'note') as ActivityType,
  title: String(r.title), channel: String(r.channel),
  relatedKey: (r.related_key as string) ?? null, relatedLabel: (r.related_label as string) ?? null,
  link: (r.link as string) ?? null, previewUrl: (r.preview_url as string) ?? null,
  previewNote: (r.preview_note as string) ?? null,
  status: ((ACTIVITY_STATUSES as readonly string[]).includes(String(r.status)) ? r.status : 'draft') as ActivityStatus,
  response: (r.response as string) ?? null, details: (r.details as string) ?? null,
  test: Number(r.test) === 1, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  deletedAt: r.deleted_at === null || r.deleted_at === undefined ? null : Number(r.deleted_at),
});
const COLS = 'id,date,time,type,title,channel,related_key,related_label,link,preview_url,preview_note,status,response,details,test,created_at,updated_at,deleted_at';
const get = (q: Q, id: number): ActivityEntry | null => {
  const rows = q(`SELECT ${COLS} FROM activity_log WHERE id = ?`, id) as Row[];
  return rows[0] ? rowToEntry(rows[0]) : null;
};
const audit = (q: Q, activityId: number, action: ActivityAudit['action'], summary: string, now: number) =>
  q(`INSERT INTO activity_audit (activity_id, action, summary, at) VALUES (?, ?, ?, ?)`, activityId, action, summary.slice(0, 1000), now);

export function readActivity(q: Q): { entries: ActivityEntry[]; audit: ActivityAudit[] } {
  const entries = (q(`SELECT ${COLS} FROM activity_log WHERE deleted_at IS NULL ORDER BY date DESC, COALESCE(time,'') DESC, id DESC LIMIT 1000`) as Row[]).map(rowToEntry);
  const ids = new Set(entries.map((e) => e.id));
  const rows = q(`SELECT id, activity_id, action, summary, at FROM activity_audit ORDER BY id DESC LIMIT 2000`) as Row[];
  return {
    entries,
    audit: rows.filter((r) => ids.has(Number(r.activity_id))).map((r): ActivityAudit => ({
      id: Number(r.id), activityId: Number(r.activity_id),
      action: (['created', 'edited', 'deleted'].includes(String(r.action)) ? r.action : 'edited') as ActivityAudit['action'],
      summary: String(r.summary), at: Number(r.at),
    })),
  };
}
export function createActivity(q: Q, input: ActivityInput, now: number): ActivityEntry {
  const id = Number(q(
    `INSERT INTO activity_log (date,time,type,title,channel,related_key,related_label,link,preview_url,preview_note,status,response,details,test,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    input.date, input.time, input.type, input.title, input.channel, input.relatedKey, input.relatedLabel,
    input.link, input.previewUrl, input.previewNote, input.status, input.response, input.details,
    input.test ? 1 : 0, now, now,
  )[0].id);
  const entry = get(q, id)!;
  audit(q, id, 'created', `Created: ${activitySummary(entry)}`, now);
  return entry;
}
export function updateActivity(q: Q, id: number, input: ActivityInput, now: number): ActivityEntry | null {
  const before = get(q, id);
  if (!before || before.deletedAt) return null;
  const changed = activityChangedFields(before, input);
  q(`UPDATE activity_log SET date=?,time=?,type=?,title=?,channel=?,related_key=?,related_label=?,link=?,preview_url=?,preview_note=?,status=?,response=?,details=?,test=?,updated_at=? WHERE id=? AND deleted_at IS NULL`,
    input.date, input.time, input.type, input.title, input.channel, input.relatedKey, input.relatedLabel,
    input.link, input.previewUrl, input.previewNote, input.status, input.response, input.details,
    input.test ? 1 : 0, now, id);
  const after = get(q, id)!;
  audit(q, id, 'edited', changed.length
    ? `Edited ${changed.join(', ')}: ${activitySummary(before)} → ${activitySummary(after)}`
    : `Saved with no field changes: ${activitySummary(after)}`, now);
  return after;
}
export function deleteActivity(q: Q, id: number, now: number): ActivityEntry | null {
  const before = get(q, id);
  if (!before) return null;
  if (before.deletedAt) return before;
  q(`UPDATE activity_log SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL`, now, now, id);
  audit(q, id, 'deleted', `Deleted: ${activitySummary(before)}`, now);
  return get(q, id);
}
