// 3.0.2: Marco's per-item notes. Additive table, sync never touches it; the
// dashboard response carries the notes for the items it lists. Pure SQL like
// tap-store, so scripts/test-note-research.mjs runs the same statements against
// node:sqlite that the Durable Object runs. Input is validated in src/item-note.ts.
import type { ItemNote } from '../src/item-note';
import type { Q } from './tap-store';

export type { ItemNote };

export function ensureNoteSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS item_note (
    key TEXT PRIMARY KEY, text TEXT NOT NULL, updated_at INTEGER NOT NULL)`);
}

type Row = { key: string; text: string; updated_at: number };
const toNote = (r: Row): ItemNote => ({ key: r.key, text: r.text, updatedAt: Number(r.updated_at) });

export const getNote = (q: Q, key: string): ItemNote | null => {
  const r = (q(`SELECT key, text, updated_at FROM item_note WHERE key = ?`, key) as Row[])[0];
  return r ? toNote(r) : null;
};

/** Save (or overwrite) the one note for an item. */
export function upsertNote(q: Q, key: string, text: string, now: number): ItemNote {
  q(`INSERT INTO item_note (key, text, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`, key, text, now);
  return { key, text, updatedAt: now };
}

/** Clear an item's note. True when a note was there, false when it was already gone. */
export const deleteNote = (q: Q, key: string): boolean =>
  q(`DELETE FROM item_note WHERE key = ? RETURNING key`, key).length > 0;

/**
 * Notes for the given item keys, ordered by key. Omit keys for every note;
 * an empty list reads nothing. Keys are deduped and read in chunks, so a full
 * board of keys stays under SQLite's bound-parameter limit.
 */
export function listNotes(q: Q, keys?: readonly string[]): ItemNote[] {
  if (keys === undefined) return (q(`SELECT key, text, updated_at FROM item_note ORDER BY key`) as Row[]).map(toNote);
  const want = [...new Set(keys)];
  const out: ItemNote[] = [];
  for (let i = 0; i < want.length; i += 400) {
    const chunk = want.slice(i, i + 400);
    out.push(...(q(`SELECT key, text, updated_at FROM item_note WHERE key IN (${chunk.map(() => '?').join(', ')})`, ...chunk) as Row[]).map(toNote));
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** The dashboard response shape: notes by item key, only for items that have one. */
export function notesMap(q: Q, keys?: readonly string[]): Record<string, ItemNote> {
  return Object.fromEntries(listNotes(q, keys).map((n) => [n.key, n]));
}
