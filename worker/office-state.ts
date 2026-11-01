import { DurableObject } from 'cloudflare:workers';
import { TEAM, STALE_WORKING_MS, FEED_SILENCE_WARN_MS, type BotState } from '../src/team';
import { etMidnight } from '../src/time';
import type { With } from '../src/with';
import type { Env } from './env';

export interface UsageReading {
  percentLeft: number;
  resetsAt: number;
  readAt: number;
  receivedAt: number;
}

export interface BotSnapshot {
  botId: string;
  state: BotState;
  line: string;
  updatedAt: number | null;
  stale: boolean;
  /** 1.5.0: who the bot named in its latest push (a meeting or a handoff), or null */
  with: With | null;
}

/** One real status change, as the bot pushed it. */
export interface HistoryEvent {
  botId: string;
  state: BotState;
  from: BotState | null;
  line: string;
  at: number;
}

/** Today in ET, from the history table only. Lists hold bot ids, oldest first. */
export interface TodaySummary {
  since: number;
  done: string[];
  waiting: string[];
  error: string[];
}

export interface OfficeSnapshot {
  now: number;
  bots: BotSnapshot[];
  history: HistoryEvent[];
  today: TodaySummary;
  /** When the history log started. Changes before this were never recorded. */
  historySince: number | null;
  usage: UsageReading | null;
  feed: {
    lastPush: number | null;
    lastHeartbeat: number | null;
    watchingSince: number;
    silentForMs: number;
    healthy: boolean;
  };
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;
const FEED_ITEMS = 10;
const HISTORY_KEEP_MS = 8 * 24 * 60 * 60 * 1000;
const HISTORY_KEEP_ROWS = 3000;

/**
 * One Durable Object (SQLite-backed) holds the whole office:
 * latest status per bot, the usage reading, feed health and login throttling.
 */
export class OfficeState extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS status (
      bot_id TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      line TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`);
    // Every real state change, newest last. Feeds the activity panel and the daily summary.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bot_id TEXT NOT NULL,
      state TEXT NOT NULL,
      from_state TEXT,
      line TEXT NOT NULL,
      at INTEGER NOT NULL
    )`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS history_at ON history (at)`);
    // 1.5.0: the optional `with` field, stored already parsed (mode:id,id), never free text.
    try { this.sql.exec(`ALTER TABLE status ADD COLUMN with_ TEXT`); } catch { /* column already there */ }
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS login_fail (ip TEXT NOT NULL, at INTEGER NOT NULL)`);
    // watchingSince: when this office first came online. Used as the feed
    // baseline so a brand new office is not flagged as silent.
    this.sql.exec(`INSERT OR IGNORE INTO meta (key, value) VALUES ('watchingSince', ?)`, String(Date.now()));
    this.sql.exec(`INSERT OR IGNORE INTO meta (key, value) VALUES ('historySince', ?)`, String(Date.now()));
  }

  private getMeta(key: string): string | null {
    const rows = this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, key).toArray();
    return rows.length ? rows[0].value : null;
  }

  private setMeta(key: string, value: string) {
    this.sql.exec(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
  }

  /** Every push replaces `with`: a push without it clears any meeting or handoff. */
  async setStatus(botId: string, state: BotState, line: string, now: number, w: With | null = null): Promise<void> {
    const prev = this.sql.exec<{ state: string }>(`SELECT state FROM status WHERE bot_id = ?`, botId).toArray()[0];
    // Only a change of state goes in the log. A new line on the same state just updates the status row.
    if (!prev || prev.state !== state) {
      this.sql.exec(`INSERT INTO history (bot_id, state, from_state, line, at) VALUES (?, ?, ?, ?, ?)`, botId, state, prev ? prev.state : null, line, now);
      this.sql.exec(`DELETE FROM history WHERE at < ? OR id <= (SELECT MAX(id) FROM history) - ?`, now - HISTORY_KEEP_MS, HISTORY_KEEP_ROWS);
    }
    this.sql.exec(
      `INSERT INTO status (bot_id, state, line, updated_at, with_) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(bot_id) DO UPDATE SET state = excluded.state, line = excluded.line, updated_at = excluded.updated_at, with_ = excluded.with_`,
      botId, state, line, now, w ? JSON.stringify(w) : null,
    );
    this.setMeta('lastPush', String(now));
  }

  async setUsage(reading: Omit<UsageReading, 'receivedAt'>, now: number): Promise<void> {
    this.setMeta('usage', JSON.stringify({ ...reading, receivedAt: now }));
    this.setMeta('lastPush', String(now));
  }

  async heartbeat(now: number): Promise<void> {
    this.setMeta('lastHeartbeat', String(now));
  }

  async snapshot(now: number): Promise<OfficeSnapshot> {
    const rows = this.sql
      .exec<{ bot_id: string; state: string; line: string; updated_at: number; with_: string | null }>(`SELECT bot_id, state, line, updated_at, with_ FROM status`)
      .toArray();
    const byId = new Map(rows.map((r) => [r.bot_id, r]));
    const bots: BotSnapshot[] = TEAM.map((m) => {
      const r = byId.get(m.botId);
      if (!r) return { botId: m.botId, state: 'idle', line: '', updatedAt: null, stale: false, with: null };
      const state = r.state as BotState;
      return {
        botId: m.botId,
        state,
        line: r.line,
        updatedAt: r.updated_at,
        stale: state === 'working' && now - r.updated_at > STALE_WORKING_MS,
        with: readWith(r.with_),
      };
    });
    const usageRaw = this.getMeta('usage');
    const lastPush = numOrNull(this.getMeta('lastPush'));
    const lastHeartbeat = numOrNull(this.getMeta('lastHeartbeat'));
    const watchingSince = numOrNull(this.getMeta('watchingSince')) ?? now;
    const lastSignal = Math.max(lastPush ?? 0, lastHeartbeat ?? 0, watchingSince);
    const silentForMs = Math.max(0, now - lastSignal);
    const history = this.sql
      .exec<{ bot_id: string; state: string; from_state: string | null; line: string; at: number }>(
        `SELECT bot_id, state, from_state, line, at FROM history ORDER BY id DESC LIMIT ?`, FEED_ITEMS)
      .toArray()
      .map((r) => ({ botId: r.bot_id, state: r.state as BotState, from: r.from_state as BotState | null, line: r.line, at: r.at }));
    const since = etMidnight(now);
    const today: TodaySummary = { since, done: [], waiting: [], error: [] };
    const seen = { done: new Set<string>(), error: new Set<string>() };
    for (const r of this.sql.exec<{ bot_id: string; state: string }>(`SELECT bot_id, state FROM history WHERE at >= ? ORDER BY id`, since)) {
      if ((r.state === 'done' || r.state === 'error') && !seen[r.state].has(r.bot_id)) {
        seen[r.state].add(r.bot_id);
        today[r.state].push(r.bot_id);
      }
    }
    // Waiting on Marco: bots whose latest real push is "waiting".
    for (const b of bots) if (b.state === 'waiting') today.waiting.push(b.botId);
    return {
      now,
      bots,
      history,
      today,
      historySince: numOrNull(this.getMeta('historySince')),
      usage: usageRaw ? (JSON.parse(usageRaw) as UsageReading) : null,
      feed: { lastPush, lastHeartbeat, watchingSince, silentForMs, healthy: silentForMs < FEED_SILENCE_WARN_MS },
    };
  }

  /** Returns true if this IP may try a password right now. */
  async loginAllowed(ip: string, now: number): Promise<boolean> {
    this.sql.exec(`DELETE FROM login_fail WHERE at < ?`, now - LOGIN_WINDOW_MS);
    const row = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM login_fail WHERE ip = ?`, ip).one();
    return row.n < LOGIN_MAX_FAILS;
  }

  async loginFailed(ip: string, now: number): Promise<void> {
    this.sql.exec(`INSERT INTO login_fail (ip, at) VALUES (?, ?)`, ip, now);
  }

  async loginSucceeded(ip: string): Promise<void> {
    this.sql.exec(`DELETE FROM login_fail WHERE ip = ?`, ip);
  }
}

/** Stored `with` back to an object. Only ever written by setStatus after validation. */
function readWith(v: string | null): With | null {
  if (!v) return null;
  try {
    const o = JSON.parse(v) as With;
    return (o.mode === 'meeting' || o.mode === 'handoff') && Array.isArray(o.ids) ? { mode: o.mode, ids: o.ids.filter((x) => typeof x === 'string') } : null;
  } catch {
    return null;
  }
}

function numOrNull(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
