// 2.1: the tap log's SQL, kept pure so node can run the same statements against node:sqlite
// (scripts/test-tap-store.mjs) that the Durable Object runs. `q` runs one statement and returns
// its rows. Schema changes are additive only: new columns on tap_log, a partial unique index.
// 2.0 code never reads tap_log, so a rollback to 2.0 is safe; older 2.1 code ignores the columns.
import { STATE_TAPS, TAPS_READ_MAX, type Tap, type TapInput, type TapKind, type TapsOlder } from '../src/dashboard-taps';

export type Q = (sql: string, ...args: (string | number | null)[]) => Record<string, unknown>[];

const COLS = 'id, item_key, kind, value, at, undone_at, title';
const STATUS_IN = `(${STATE_TAPS.map((k) => `'${k}'`).join(', ')}, 'done', 'snooze')`;

/** Columns added after the first 2.1 table: name and type. */
export const TAP_COLUMNS = [['title', 'TEXT'], ['client_id', 'TEXT']] as const;

export function ensureTapSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS tap_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_key TEXT NOT NULL, kind TEXT NOT NULL, value TEXT, at INTEGER NOT NULL, undone_at INTEGER)`);
  q(`CREATE INDEX IF NOT EXISTS tap_log_key ON tap_log (item_key)`);
  // Levi P3: the item's title at tap time. Levi P2: the page's own id for the tap (idempotent).
  // Levi recheck: read the columns first and add only the missing ones, so any real error throws.
  const have = new Set(q(`PRAGMA table_info(tap_log)`).map((r) => String(r.name)));
  for (const [name, type] of TAP_COLUMNS) if (!have.has(name)) q(`ALTER TABLE tap_log ADD COLUMN ${name} ${type}`);
  q(`CREATE UNIQUE INDEX IF NOT EXISTS tap_log_client ON tap_log (client_id) WHERE client_id IS NOT NULL`);
}

type Row = { id: number; item_key: string; kind: string; value: string | null; at: number; undone_at: number | null; title: string | null };
export function rowToTap(r: Row): Tap {
  let value: Tap['value'] = null;
  if (r.value) try { value = JSON.parse(r.value); } catch { /* stored by us, so never */ }
  return { id: r.id, key: r.item_key, kind: r.kind as TapKind, value, at: r.at, undoneAt: r.undone_at, title: r.title ?? null };
}

/** The newest taps, oldest first, for the lists. */
export function readListed(q: Q, limit = TAPS_READ_MAX): Tap[] {
  return (q(`SELECT ${COLS} FROM tap_log ORDER BY id DESC LIMIT ?`, limit) as Row[]).reverse().map(rowToTap);
}

/**
 * What the list leaves out still counts (Levi P2): sums over every live tap older than the list,
 * in SQL. Null when the list holds every tap.
 */
export function readOlder(q: Q, listed: Tap[], limit = TAPS_READ_MAX): TapsOlder | null {
  if (listed.length < limit) return null;
  const before = listed[0].id;
  const status = (q(`SELECT ${COLS} FROM tap_log WHERE id IN (SELECT MAX(id) FROM tap_log WHERE id < ? AND undone_at IS NULL AND kind IN ${STATUS_IN} GROUP BY item_key, kind)`, before) as Row[]).map(rowToTap);
  const hours = q(`SELECT item_key AS key, json_extract(value, '$.week') AS week, SUM(json_extract(value, '$.hours')) AS hours FROM tap_log WHERE id < ? AND undone_at IS NULL AND kind = 'hours' GROUP BY item_key, week`, before)
    .map((r) => ({ key: String(r.key), week: String(r.week), hours: Math.round(Number(r.hours) * 100) / 100 }));
  const paid = q(`SELECT item_key AS key, json_extract(value, '$.date') AS date, SUM(json_extract(value, '$.amount')) AS amount FROM tap_log WHERE id < ? AND undone_at IS NULL AND kind = 'paid' GROUP BY item_key, date`, before)
    .map((r) => ({ key: String(r.key), date: String(r.date), amount: Number(r.amount) }));
  // one row per item, kind and clock hour: every hour sits inside one ET day, so weeks stay exact
  const marks = q(`SELECT item_key AS key, kind, MIN(at) AS at FROM tap_log WHERE id < ? AND undone_at IS NULL AND kind IN ('sent', 'replied') GROUP BY item_key, kind, at / 3600000`, before)
    .map((r) => ({ key: String(r.key), kind: r.kind as 'sent' | 'replied', at: Number(r.at) }));
  return { before, status, hours, paid, marks };
}

/** Key order never matters when two values are compared. */
const canon = (v: unknown): string => (v && typeof v === 'object' ? `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v ?? null));
/**
 * The same tap again: same item, same kind and the same values (Levi recheck). Snooze is the one
 * exception: the Worker sets its end date, so a retry after midnight still matches.
 */
export const sameTap = (a: Pick<Tap, 'key' | 'kind' | 'value'>, b: Pick<TapInput, 'key' | 'kind' | 'value'>) =>
  a.key === b.key && a.kind === b.kind && (a.kind === 'snooze' || canon(a.value) === canon(b.value));

/** The tap a client id already made, if any. */
export function byClientId(q: Q, clientId: string): (Tap & { clientMatch: (t: TapInput) => boolean }) | null {
  const r = (q(`SELECT ${COLS} FROM tap_log WHERE client_id = ?`, clientId) as Row[])[0];
  if (!r) return null;
  const tap = rowToTap(r);
  return { ...tap, clientMatch: (t) => sameTap(tap, t) };
}

export function insertTap(q: Q, tap: TapInput, title: string | null, now: number): Tap {
  const id = Number(q(`INSERT INTO tap_log (item_key, kind, value, at, title, client_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`, tap.key, tap.kind, tap.value ? JSON.stringify(tap.value) : null, now, title, tap.clientId)[0].id);
  return { id, key: tap.key, kind: tap.kind, value: tap.value, at: now, undoneAt: null, title };
}

export function undoTapRow(q: Q, id: number, now: number): Tap | null {
  q(`UPDATE tap_log SET undone_at = ? WHERE id = ? AND undone_at IS NULL`, now, id);
  const r = (q(`SELECT ${COLS} FROM tap_log WHERE id = ?`, id) as Row[])[0];
  return r ? rowToTap(r) : null;
}
/** 3.0.2: permanent delete of one log entry. Returns the removed tap, or null when it never existed. */
export function deleteTapRow(q: Q, id: number): Tap | null {
  const r = (q(`SELECT ${COLS} FROM tap_log WHERE id = ?`, id) as Row[])[0];
  if (!r) return null;
  q(`DELETE FROM tap_log WHERE id = ?`, id);
  return rowToTap(r);
}
