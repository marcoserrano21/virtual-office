// 2.2: the board's SQL (card ops, permanent deletes), the speed beacon rows and the sync asks.
// Kept pure like tap-store.ts, so scripts/test-card-store.mjs runs the same statements against
// node:sqlite. Every table is new and additive; 2.1 code never reads them, so a rollback is safe.
import { cardState, fileFields, nextAutoStage, rowOf, type AutoAdvanceStage, type CardInput, type CardOp, type Fields } from '../src/board';
import type { DashboardSnapshot } from '../src/dashboard-model';
import type { Q } from './tap-store';
import { VITALS_KEEP, VITALS_PAGES, VITALS_SHOWN, type Vital, type VitalsInput } from '../src/vitals';
import type { Counts } from '../src/sync-guard';

export function ensureBoardSchema(q: Q): void {
  // Every dashboard move, edit and conflict choice. Undo sets undone_at. A sync never touches it.
  q(`CREATE TABLE IF NOT EXISTS card_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_key TEXT NOT NULL, op TEXT NOT NULL, value TEXT NOT NULL, base TEXT NOT NULL, at INTEGER NOT NULL, undone_at INTEGER, title TEXT, client_id TEXT, input TEXT)`);
  q(`CREATE INDEX IF NOT EXISTS card_log_key ON card_log (item_key)`);
  q(`CREATE UNIQUE INDEX IF NOT EXISTS card_log_client ON card_log (client_id) WHERE client_id IS NOT NULL`);
  // Permanent deletes (Marco, Nov 28): the item's ops and taps are removed; this row only keeps a
  // later sync from bringing the card back. There is no restore.
  q(`CREATE TABLE IF NOT EXISTS card_deleted (item_key TEXT PRIMARY KEY, title TEXT NOT NULL, at INTEGER NOT NULL, client_id TEXT, taps_removed INTEGER NOT NULL)`);
  q(`CREATE UNIQUE INDEX IF NOT EXISTS card_deleted_client ON card_deleted (client_id) WHERE client_id IS NOT NULL`);
  q(`CREATE TABLE IF NOT EXISTS vitals (id INTEGER PRIMARY KEY AUTOINCREMENT, page TEXT NOT NULL, load_ms INTEGER, lcp INTEGER, inp INTEGER, cls REAL, draws INTEGER, vw INTEGER, at INTEGER NOT NULL)`);
  // Sync asks ("data changed, OK to sync?") and drop-guard trips, both answered in Needs you.
  q(`CREATE TABLE IF NOT EXISTS sync_ask (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, hash TEXT, counts TEXT NOT NULL, prev TEXT, at INTEGER NOT NULL, decision TEXT, decided_at INTEGER, closed_at INTEGER)`);
}

// ---------- card ops ----------
type Row = { id: number; item_key: string; op: string; value: string; base: string; at: number; undone_at: number | null; title: string | null };
const COLS = 'id, item_key, op, value, base, at, undone_at, title';
const parse = (s: string): Fields => { try { return JSON.parse(s) as Fields; } catch { return {}; } };
const toOp = (r: Row): CardOp => ({ id: r.id, key: r.item_key, op: r.op as CardOp['op'], value: parse(r.value), base: parse(r.base), at: r.at, undoneAt: r.undone_at, title: r.title });

export const CARDS_READ_MAX = 2000;
export function readCards(q: Q, limit = CARDS_READ_MAX): CardOp[] {
  return (q(`SELECT ${COLS} FROM card_log ORDER BY id DESC LIMIT ?`, limit) as Row[]).reverse().map(toOp);
}
/** The input a client id already wrote (an op or a delete), to tell a retry from a reuse. */
export function cardByClientId(q: Q, clientId: string): { kind: 'op'; op: CardOp; input: string } | { kind: 'delete'; key: string; title: string; at: number; tapsRemoved: number } | null {
  const r = (q(`SELECT ${COLS}, input FROM card_log WHERE client_id = ?`, clientId) as (Row & { input: string })[])[0];
  if (r) return { kind: 'op', op: toOp(r), input: r.input };
  const d = q(`SELECT item_key, title, at, taps_removed FROM card_deleted WHERE client_id = ?`, clientId)[0];
  return d ? { kind: 'delete', key: String(d.item_key), title: String(d.title), at: Number(d.at), tapsRemoved: Number(d.taps_removed) } : null;
}
/** What makes two requests "the same op": key, op, pick and the fields, key order aside. */
export const inputSig = (i: Pick<CardInput, 'key' | 'op' | 'fields' | 'pick'>) => JSON.stringify([i.key, i.op, i.pick, Object.keys(i.fields).sort().map((k) => [k, i.fields[k]])]);

export function insertCard(q: Q, i: CardInput, value: Fields, base: Fields, title: string, now: number): CardOp {
  const id = Number(q(`INSERT INTO card_log (item_key, op, value, base, at, title, client_id, input) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, i.key, i.op, JSON.stringify(value), JSON.stringify(base), now, title, i.clientId, inputSig(i))[0].id);
  return { id, key: i.key, op: i.op, value, base, at: now, undoneAt: null, title };
}
export function undoCard(q: Q, id: number, now: number): CardOp | null {
  q(`UPDATE card_log SET undone_at = ? WHERE id = ? AND undone_at IS NULL`, now, id);
  const r = (q(`SELECT ${COLS} FROM card_log WHERE id = ?`, id) as Row[])[0];
  return r ? toOp(r) : null;
}

/**
 * 3.4: forward-only prospect stage auto-advance (reply -> Replied, proposal -> Proposal,
 * agreement accepted -> Won). Reads current effective status (file + card_log) so it never
 * demotes a prospect that is already at or past the target stage, and never revives Not a fit / Dropped.
 */
export function autoAdvanceProspect(
  q: Q, snapshot: DashboardSnapshot | null, key: string, target: AutoAdvanceStage, now: number,
): CardOp | null {
  if (!snapshot || !key.startsWith('prospect:') || isDeleted(q, key)) return null;
  const found = rowOf(snapshot, key);
  if (!found || found.kind !== 'prospect') return null;
  const file = fileFields('prospect', found.row);
  const current = String(cardState('prospect', key, file, readCards(q)).fields.status ?? file.status ?? '');
  const next = nextAutoStage(current, target);
  if (!next) return null;
  return insertCard(
    q,
    { key, op: 'move', fields: { status: next }, pick: null, clientId: null },
    { status: next },
    { status: file.status ?? null },
    'name' in found.row ? found.row.name : found.row.title,
    now,
  );
}

export const isDeleted = (q: Q, key: string) => q(`SELECT 1 FROM card_deleted WHERE item_key = ?`, key).length > 0;
export const readDeleted = (q: Q) => q(`SELECT item_key, title, at FROM card_deleted ORDER BY at DESC LIMIT 500`).map((r) => ({ key: String(r.item_key), title: String(r.title), at: Number(r.at) }));
/**
 * Permanent delete: every op and every tap on the item go (Paid and Hours included, so the
 * totals drop with it), and its synced text. Call inside one transaction.
 */
export function deleteItem(q: Q, key: string, title: string, clientId: string | null, now: number): number {
  const taps = Number(q(`SELECT COUNT(*) AS n FROM tap_log WHERE item_key = ?`, key)[0].n);
  q(`DELETE FROM tap_log WHERE item_key = ?`, key);
  q(`DELETE FROM card_log WHERE item_key = ?`, key);
  q(`DELETE FROM dashboard_body WHERE key = ?`, key);
  q(`INSERT INTO card_deleted (item_key, title, at, client_id, taps_removed) VALUES (?, ?, ?, ?, ?)`, key, title, now, clientId, taps);
  return taps;
}

// ---------- vitals ----------
export function insertVital(q: Q, v: VitalsInput, now: number): void {
  q(`INSERT INTO vitals (page, load_ms, lcp, inp, cls, draws, vw, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, v.page, v.load, v.lcp, v.inp, v.cls, v.draws, v.vw, now);
  q(`DELETE FROM vitals WHERE id <= (SELECT MAX(id) FROM vitals) - ?`, VITALS_KEEP);
}
export function readVitals(q: Q): Record<string, Vital[]> {
  const out: Record<string, Vital[]> = {};
  for (const page of VITALS_PAGES) out[page] = q(`SELECT page, load_ms, lcp, inp, cls, draws, vw, at FROM vitals WHERE page = ? ORDER BY id DESC LIMIT ?`, page, VITALS_SHOWN)
    .map((r) => ({ page, load: r.load_ms as number | null, lcp: r.lcp as number | null, inp: r.inp as number | null, cls: r.cls as number | null, draws: r.draws as number | null, vw: r.vw as number | null, at: Number(r.at) }));
  return out;
}

// ---------- sync asks and guard trips ----------
export interface SyncAsk { id: number; kind: 'ask' | 'trip'; counts: Counts; prev: Counts | null; at: number; decision: 'ok' | 'no' | null; decidedAt: number | null; closedAt: number | null; hash: string | null }
type AskRow = { id: number; kind: string; hash: string | null; counts: string; prev: string | null; at: number; decision: string | null; decided_at: number | null; closed_at: number | null };
const toAsk = (r: AskRow): SyncAsk => ({ id: r.id, kind: r.kind as SyncAsk['kind'], hash: r.hash, counts: JSON.parse(r.counts), prev: r.prev ? JSON.parse(r.prev) : null, at: r.at, decision: r.decision as SyncAsk['decision'], decidedAt: r.decided_at, closedAt: r.closed_at });
const ASK_COLS = 'id, kind, hash, counts, prev, at, decision, decided_at, closed_at';
/** Open items: not yet posted or superseded. The newest 20 rows are kept. */
export const openAsks = (q: Q): SyncAsk[] => (q(`SELECT ${ASK_COLS} FROM sync_ask WHERE closed_at IS NULL ORDER BY id DESC LIMIT 20`) as AskRow[]).map(toAsk);
export const askById = (q: Q, id: number): SyncAsk | null => { const r = (q(`SELECT ${ASK_COLS} FROM sync_ask WHERE id = ?`, id) as AskRow[])[0]; return r ? toAsk(r) : null; };
/** One open item per kind and content: the same change again refreshes nothing and returns it. */
export function upsertAsk(q: Q, kind: 'ask' | 'trip', hash: string | null, counts: Counts, prev: Counts | null, now: number): SyncAsk {
  const same = (q(`SELECT ${ASK_COLS} FROM sync_ask WHERE closed_at IS NULL AND kind = ? AND counts = ? AND IFNULL(hash, '') = IFNULL(?, '') ORDER BY id DESC LIMIT 1`, kind, JSON.stringify(counts), hash) as AskRow[])[0];
  if (same) return toAsk(same);
  // a newer change replaces an older open ask of the same kind (one open ask at a time)
  q(`UPDATE sync_ask SET closed_at = ? WHERE closed_at IS NULL AND kind = ?`, now, kind);
  const id = Number(q(`INSERT INTO sync_ask (kind, hash, counts, prev, at) VALUES (?, ?, ?, ?, ?) RETURNING id`, kind, hash, JSON.stringify(counts), prev ? JSON.stringify(prev) : null, now)[0].id);
  q(`DELETE FROM sync_ask WHERE id <= ? - 20`, id);
  return askById(q, id)!;
}
export function decideAsk(q: Q, id: number, decision: 'ok' | 'no', now: number): SyncAsk | null {
  q(`UPDATE sync_ask SET decision = ?, decided_at = ? WHERE id = ? AND closed_at IS NULL AND decision IS NULL`, decision, now, id);
  return askById(q, id);
}
/** After a post lands: close every open ask and trip (the data they asked about is now live or old). */
export const closeAsks = (q: Q, now: number) => q(`UPDATE sync_ask SET closed_at = ? WHERE closed_at IS NULL`, now);
