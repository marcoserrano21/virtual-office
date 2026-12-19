// 3.0.2: Marco's own note on one dashboard item (prospect, project or message).
// One note per item, stored in the Durable Object (item_note), never in the synced
// snapshot, so an agent sync can never erase it. Pure, shared by page, Worker and tests.
// Text goes through the same sanitizer as detail bodies: no emails, phone numbers,
// secret lines or private links are ever stored, even in Marco's own note.
import { sanitizeBody } from './dashboard-sanitize.ts';
import type { Result } from './dashboard-model.ts';

/** Items that can carry a note. Scorecards and shelf files cannot. */
export const NOTE_KEY = /^(prospect|project|comm):[a-z0-9][a-z0-9-]{0,79}$/;
export const NOTE_TEXT_MAX = 16_000;
/** Raw input cap before sanitizing; kept above NOTE_TEXT_MAX so sanitizer expansion is refused, never silently cut. */
export const NOTE_RAW_MAX = 32_000;
/** JSON body byte limit for /api/dashboard/note so any valid NOTE_TEXT_MAX note fits with multibyte UTF-8 and JSON escaping. */
export const NOTE_BODY_MAX_BYTES = 128 * 1024;

export interface ItemNote {
  key: string;
  text: string;
  /** When Marco last saved it (ms). */
  updatedAt: number;
}

export interface NoteInput {
  key: string;
  /** The sanitized note, 1 to NOTE_TEXT_MAX chars, or null to clear the note. */
  text: string | null;
}

export const isNoteKey = (v: unknown): v is string => typeof v === 'string' && NOTE_KEY.test(v);

/** "prospect:lake-nona-clean-co" -> { kind: 'prospect', id: 'lake-nona-clean-co' }, else null. */
export function parseNoteKey(key: unknown): { kind: 'prospect' | 'project' | 'comm'; id: string } | null {
  if (!isNoteKey(key)) return null;
  const i = key.indexOf(':');
  return { kind: key.slice(0, i) as 'prospect' | 'project' | 'comm', id: key.slice(i + 1) };
}

/**
 * Validate a save-note body { key, text }. Empty, missing or whitespace-only text
 * means clear the note (text: null), so the drawer needs one endpoint for save and
 * clear. A stored note is always 1 to NOTE_TEXT_MAX sanitized chars: over-long
 * input is an error Marco can fix, not a silent truncation of his words.
 */
export function parseNoteInput(raw: unknown): Result<NoteInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (!isNoteKey(r.key)) return { ok: false, error: 'key must be prospect:, project: or comm: plus an id' };
  if (r.text === undefined || r.text === null) return { ok: true, value: { key: r.key, text: null } };
  if (typeof r.text !== 'string') return { ok: false, error: 'text must be a string' };
  if (r.text.length > NOTE_RAW_MAX) return { ok: false, error: `note is too long (max ${NOTE_TEXT_MAX} characters)` };
  if (!r.text.trim()) return { ok: true, value: { key: r.key, text: null } };
  // Sanitized with a high cap so the length check below sees the real text;
  // sanitizeBody's own cut-and-note behaviour must never shorten Marco's note.
  const text = sanitizeBody(r.text, [], NOTE_RAW_MAX);
  if (!text) return { ok: true, value: { key: r.key, text: null } };
  if (text.length > NOTE_TEXT_MAX) return { ok: false, error: `note is too long (max ${NOTE_TEXT_MAX} characters)` };
  return { ok: true, value: { key: r.key, text } };
}
