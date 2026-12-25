// Sample data for the public /demo route. Every status, line, time and usage number here
// is made up on purpose, and the demo says so on screen. Bot ids are replaced with
// sample-NN at build time, so no real id ships in the demo bundle.
import { TEAM, byKey, isActiveBot, type BotState } from './team';
import type { Snapshot, HistoryEvent } from './api';
import type { With } from './with';
import { etMidnight } from './time';

const PLAN: [string, BotState, string, number, string?][] = [
  ['iggy', 'working', 'CEO running Serrano Signal day to day', 2],
  ['killua', 'working', 'Lining up the sprint plan', 3],
  ['kurapika', 'waiting', 'Needs a yes on the spec', 26 * 60],
  ['lelouch', 'done', 'Quarter themes drafted', 9],
  ['yor', 'waiting', 'Draft ready for approval', 5 * 60],
  ['senku', 'error', 'Sample calculation needs review', 7],
  ['levi', 'blocked', 'Needs the motion spec first', 25, 'gojo'],
  ['gojo', 'working', 'Timing a page transition', 10],
];
/** Phase 1: bots the demo leaves as never pushed, so "No update yet" shows up too */
const NEVER = new Set(['clipbot']);

export function demoSnapshot(now = Date.now()): Snapshot {
  // Everyone not in the plan went idle a while back, except the never-pushed ones.
  const bots = TEAM.filter(isActiveBot).map((m, i) => {
    const at = NEVER.has(m.key) ? null : now - (40 + i * 6) * 60000;
    return { botId: m.botId, state: 'idle' as BotState, line: '', updatedAt: at, since: at, stale: false, with: null as With | null };
  });
  const history: HistoryEvent[] = [];
  for (const [key, state, line, ago, on] of PLAN) {
    const m = byKey(key);
    if (!m) continue;
    const b = bots.find((x) => x.botId === m.botId)!;
    b.state = state; b.line = line; b.updatedAt = now - ago * 60000; b.since = b.updatedAt;
    const target = on ? byKey(on) : undefined;
    if (target) b.with = { mode: 'blocked', ids: [target.botId] };
    history.push({ botId: m.botId, state, from: state === 'working' ? 'idle' : 'working', line, at: b.updatedAt });
  }
  history.sort((a, b) => b.at - a.at);
  const today = {
    since: etMidnight(now),
    done: history.filter((h) => h.state === 'done').map((h) => h.botId),
    waiting: bots.filter((b) => b.state === 'waiting').sort((a, b) => a.since! - b.since!).map((b) => b.botId),
    error: history.filter((h) => h.state === 'error').map((h) => h.botId),
  };
  return {
    now,
    bots,
    history: history.slice(0, 10),
    today,
    historySince: now - 6 * 3600000,
    usage: { percentLeft: 64, resetsAt: now + 3 * 86400000, readAt: now - 20 * 60000 },
    feed: { lastPush: now - 60000, lastUsagePush: now - 20 * 60000, lastHeartbeat: now - 120000, watchingSince: now - 86400000, silentForMs: 60000, healthy: true },
  };
}
