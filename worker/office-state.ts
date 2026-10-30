import { DurableObject } from 'cloudflare:workers';
import { TEAM, STALE_WORKING_MS, FEED_SILENCE_WARN_MS, type BotState } from '../src/team';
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
}

export interface OfficeSnapshot {
  now: number;
  bots: BotSnapshot[];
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
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS login_fail (ip TEXT NOT NULL, at INTEGER NOT NULL)`);
    // watchingSince: when this office first came online. Used as the feed
    // baseline so a brand new office is not flagged as silent.
    this.sql.exec(`INSERT OR IGNORE INTO meta (key, value) VALUES ('watchingSince', ?)`, String(Date.now()));
  }

  private getMeta(key: string): string | null {
    const rows = this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, key).toArray();
    return rows.length ? rows[0].value : null;
  }

  private setMeta(key: string, value: string) {
    this.sql.exec(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
  }

  async setStatus(botId: string, state: BotState, line: string, now: number): Promise<void> {
    this.sql.exec(
      `INSERT INTO status (bot_id, state, line, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(bot_id) DO UPDATE SET state = excluded.state, line = excluded.line, updated_at = excluded.updated_at`,
      botId, state, line, now,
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
      .exec<{ bot_id: string; state: string; line: string; updated_at: number }>(`SELECT bot_id, state, line, updated_at FROM status`)
      .toArray();
    const byId = new Map(rows.map((r) => [r.bot_id, r]));
    const bots: BotSnapshot[] = TEAM.map((m) => {
      const r = byId.get(m.botId);
      if (!r) return { botId: m.botId, state: 'idle', line: '', updatedAt: null, stale: false };
      const state = r.state as BotState;
      return {
        botId: m.botId,
        state,
        line: r.line,
        updatedAt: r.updated_at,
        stale: state === 'working' && now - r.updated_at > STALE_WORKING_MS,
      };
    });
    const usageRaw = this.getMeta('usage');
    const lastPush = numOrNull(this.getMeta('lastPush'));
    const lastHeartbeat = numOrNull(this.getMeta('lastHeartbeat'));
    const watchingSince = numOrNull(this.getMeta('watchingSince')) ?? now;
    const lastSignal = Math.max(lastPush ?? 0, lastHeartbeat ?? 0, watchingSince);
    const silentForMs = Math.max(0, now - lastSignal);
    return {
      now,
      bots,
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

function numOrNull(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
