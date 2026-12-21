// 3.4.11: proper Office activity/content log. Pure validation/filtering shared
// by Dashboard, Worker, calendar, CSV and tests. Entries record what happened
// (posts, outreach, replies, matching intros, business events); nothing here
// sends or publishes anything.
import type { Result } from './dashboard-model.ts';

export const ACTIVITY_TYPES = ['post', 'outreach', 'reply', 'matching', 'business-event', 'note'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  post: 'Post', outreach: 'Outreach', reply: 'Reply', matching: 'Matching intro',
  'business-event': 'Business event', note: 'Note',
};
export const ACTIVITY_STATUSES = ['draft', 'scheduled', 'sent', 'published', 'replied', 'completed', 'cancelled'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  draft: 'Draft', scheduled: 'Scheduled', sent: 'Sent', published: 'Published',
  replied: 'Replied', completed: 'Completed', cancelled: 'Cancelled',
};
export const ACTIVITY_CHANNELS = [
  'Instagram', 'X', 'LinkedIn', 'Facebook', 'Email', 'DM', 'Text', 'In person', 'Website', 'Other',
] as const;

export interface ActivityEntry {
  id: number;
  /** Local calendar day YYYY-MM-DD as entered; never timezone-shifted. */
  date: string;
  /** Optional local HH:MM as entered. */
  time: string | null;
  type: ActivityType;
  title: string;
  channel: string;
  relatedKey: string | null;
  relatedLabel: string | null;
  link: string | null;
  previewUrl: string | null;
  previewNote: string | null;
  status: ActivityStatus;
  response: string | null;
  details: string | null;
  test: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}
export interface ActivityAudit {
  id: number;
  activityId: number;
  action: 'created' | 'edited' | 'deleted';
  summary: string;
  at: number;
}
export type ActivityInput = Omit<ActivityEntry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

const err = (error: string): Result<never> => ({ ok: false, error });
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const FIELDS = ['date', 'time', 'type', 'title', 'channel', 'relatedKey', 'relatedLabel', 'link', 'previewUrl', 'previewNote', 'status', 'response', 'details', 'test'];
const RELATED = /^(?:(?:prospect|comm):[a-z0-9][a-z0-9-]{0,79}|job:[1-9]\d{0,15})$/;

function cleanLine(raw: unknown, name: string, max: number, required = false): Result<string | null> {
  if (raw === undefined || raw === null || raw === '') return required ? err(`${name} is required`) : { ok: true, value: null };
  if (typeof raw !== 'string') return err(`${name} must be text`);
  const v = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!v) return required ? err(`${name} is required`) : { ok: true, value: null };
  if (v.length > max) return err(`${name} must be at most ${max} characters`);
  return { ok: true, value: v };
}
function cleanBlock(raw: unknown, name: string, max: number): Result<string | null> {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'string') return err(`${name} must be text`);
  const v = raw.replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!v) return { ok: true, value: null };
  if (v.length > max) return err(`${name} must be at most ${max} characters`);
  return { ok: true, value: v };
}
function cleanUrl(raw: unknown, name: string): Result<string | null> {
  const line = cleanLine(raw, name, 1000);
  if (!line.ok || !line.value) return line;
  let u: URL;
  try { u = new URL(line.value); } catch { return err(`${name} must be a full http or https link`); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return err(`${name} must be a full http or https link`);
  return { ok: true, value: u.toString() };
}
export function validActivityDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseActivityInput(raw: unknown): Result<ActivityInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  for (const k of Object.keys(raw)) if (!FIELDS.includes(k)) return err(`unknown field: ${k}`);
  if (!validActivityDate(raw.date)) return err('date must be a real YYYY-MM-DD day');
  let time: string | null = null;
  if (raw.time !== undefined && raw.time !== null && raw.time !== '') {
    if (typeof raw.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) return err('time must be HH:MM');
    time = raw.time;
  }
  if (typeof raw.type !== 'string' || !(ACTIVITY_TYPES as readonly string[]).includes(raw.type)) return err('type is not a known activity type');
  if (typeof raw.status !== 'string' || !(ACTIVITY_STATUSES as readonly string[]).includes(raw.status)) return err('status is not a known activity status');
  if (typeof raw.channel !== 'string' || !(ACTIVITY_CHANNELS as readonly string[]).includes(raw.channel)) return err('channel is not a known channel');
  const title = cleanLine(raw.title, 'title', 180, true); if (!title.ok) return title;
  const relatedLabel = cleanLine(raw.relatedLabel, 'relatedLabel', 180); if (!relatedLabel.ok) return relatedLabel;
  const link = cleanUrl(raw.link, 'link'); if (!link.ok) return link;
  const previewUrl = cleanUrl(raw.previewUrl, 'previewUrl'); if (!previewUrl.ok) return previewUrl;
  const previewNote = cleanBlock(raw.previewNote, 'previewNote', 1000); if (!previewNote.ok) return previewNote;
  const response = cleanBlock(raw.response, 'response', 2000); if (!response.ok) return response;
  const details = cleanBlock(raw.details, 'details', 8000); if (!details.ok) return details;
  let relatedKey: string | null = null;
  if (raw.relatedKey !== undefined && raw.relatedKey !== null && raw.relatedKey !== '') {
    if (typeof raw.relatedKey !== 'string' || !RELATED.test(raw.relatedKey)) return err('relatedKey must look like prospect:<id>, comm:<id> or job:<id>');
    relatedKey = raw.relatedKey;
  }
  if (raw.test !== undefined && typeof raw.test !== 'boolean') return err('test must be true or false');
  return { ok: true, value: {
    date: raw.date, time, type: raw.type as ActivityType, title: title.value!, channel: raw.channel,
    relatedKey, relatedLabel: relatedLabel.value, link: link.value, previewUrl: previewUrl.value,
    previewNote: previewNote.value, status: raw.status as ActivityStatus,
    response: response.value, details: details.value, test: raw.test === true,
  } };
}

export function activitySummary(e: Pick<ActivityEntry, 'date' | 'time' | 'type' | 'title' | 'channel' | 'status' | 'relatedLabel'>): string {
  return `${e.date}${e.time ? ` ${e.time}` : ''} · ${ACTIVITY_TYPE_LABELS[e.type]} · ${e.title} · ${e.channel} · ${ACTIVITY_STATUS_LABELS[e.status]}${e.relatedLabel ? ` · ${e.relatedLabel}` : ''}`;
}
export function activityChangedFields(a: ActivityEntry, b: ActivityInput): string[] {
  const labels: [keyof ActivityInput, string][] = [
    ['date', 'date'], ['time', 'time'], ['type', 'type'], ['title', 'title'], ['channel', 'channel'],
    ['relatedKey', 'related record'], ['relatedLabel', 'related label'], ['link', 'live link'],
    ['previewUrl', 'preview link'], ['previewNote', 'preview note'], ['status', 'status'],
    ['response', 'response'], ['details', 'details'], ['test', 'sample flag'],
  ];
  return labels.filter(([k]) => a[k] !== b[k]).map(([, label]) => label);
}
export function filterActivity(entries: readonly ActivityEntry[], opts: { query?: string; type?: string; status?: string; channel?: string }): ActivityEntry[] {
  const words = (opts.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    if (e.deletedAt) return false;
    if (opts.type && e.type !== opts.type) return false;
    if (opts.status && e.status !== opts.status) return false;
    if (opts.channel && e.channel !== opts.channel) return false;
    if (!words.length) return true;
    const hay = [e.date, e.time ?? '', ACTIVITY_TYPE_LABELS[e.type], e.title, e.channel, e.relatedLabel ?? '',
      e.link ?? '', e.previewNote ?? '', ACTIVITY_STATUS_LABELS[e.status], e.response ?? '', e.details ?? '']
      .join('\n').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
export function sortActivity(entries: readonly ActivityEntry[], sort: 'newest' | 'oldest' = 'newest'): ActivityEntry[] {
  const key = (e: ActivityEntry) => `${e.date}T${e.time ?? '00:00'}`;
  return entries.filter((e) => !e.deletedAt).sort((a, b) => sort === 'oldest'
    ? key(a).localeCompare(key(b)) || a.id - b.id
    : key(b).localeCompare(key(a)) || b.id - a.id);
}
