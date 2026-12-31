// Live Ops lane feed storage: one row per lane (8 max), replaced on each
// authenticated push. Tiny by design: quota cost is one row read per lane on
// dashboard load and one upsert per push, rate limited in the Worker.
import type { LaneFeedEntry, LaneFeedInput } from '../src/lane-feed';
import { LANE_IDS } from '../src/lane-feed';
import type { Q } from './tap-store';

export function ensureLaneSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS lane_ops (
    lane_id TEXT PRIMARY KEY, body TEXT NOT NULL, updated_at INTEGER NOT NULL)`);
}

type Row = { lane_id: string; body: string; updated_at: number };

/** All stored lane entries, in canonical lane order. Corrupt rows are skipped, never fatal. */
export function readLaneFeed(q: Q): LaneFeedEntry[] {
  const rows = q(`SELECT lane_id, body, updated_at FROM lane_ops`) as Row[];
  const byId = new Map(rows.map((r) => [r.lane_id, r]));
  const out: LaneFeedEntry[] = [];
  for (const id of LANE_IDS) {
    const r = byId.get(id);
    if (!r) continue;
    try {
      const entry = JSON.parse(r.body) as LaneFeedEntry;
      if (entry && entry.id === id) out.push({ ...entry, updatedAt: Number(r.updated_at) });
    } catch { /* skip corrupt row */ }
  }
  return out;
}

/** Upsert one lane. updatedAt is the server clock passed in, never the client's. */
export function upsertLane(q: Q, input: LaneFeedInput, now: number): LaneFeedEntry {
  const entry: LaneFeedEntry = { ...input, updatedAt: now };
  q(`INSERT INTO lane_ops (lane_id, body, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(lane_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
    input.id, JSON.stringify(entry), now);
  return entry;
}
