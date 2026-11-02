// Sample data for the public /demo route. Every status, line, time and usage number here
// is made up on purpose, and the demo says so on screen. Bot ids are replaced with
// sample-NN at build time, so no real id ships in the demo bundle.
import { TEAM, type BotState } from './team';
import type { Snapshot, HistoryEvent } from './api';
import type { With } from './with';
import { etMidnight } from './time';

const PLAN: [string, BotState, string, number, string?][] = [
  // shortName, state, line, minutes ago, blocked on (shortName)
  ['Killua', 'working', 'Lining up the sprint plan', 3],
  // Phase 1: one wait past a day and one past 4 hours, so the banner shows both levels
  ['Kurapika', 'waiting', 'Needs a yes on the spec', 26 * 60],
  ['Lelouch', 'done', 'Quarter themes drafted', 9],
  ['Nami', 'working', 'Prepping a client call', 4],
  ['Erwin', 'working', 'Clearing the ops queue', 2],
  ['Nobara', 'working', 'Drafting a post', 5],
  ['Denji', 'waiting', 'Ready for review', 5 * 60],
  ['Yuta', 'waiting', 'Profile draft ready for your OK', 12],
  ['Hange', 'done', 'Thread summarized', 18],
  ['Nanami', 'error', 'Login expired', 7],
  ['Armin', 'working', 'Charting a trend', 1],
  ['Fern', 'blocked', 'Needs the motion spec first', 25, 'Gojo'],
  ['Gojo', 'working', 'Timing a page transition', 10],
];
/** Phase 1: bots the demo leaves as never pushed, so "No update yet" shows up too */
const NEVER = new Set(['Clip Bot']);

export function demoSnapshot(now = Date.now()): Snapshot {
  const byShort = new Map(TEAM.map((m) => [m.shortName, m]));
  // Everyone not in the plan went idle a while back, except the never-pushed ones.
  const bots = TEAM.filter((m) => !m.lead).map((m, i) => {
    const at = NEVER.has(m.shortName) ? null : now - (40 + i * 6) * 60000;
    return { botId: m.botId, state: 'idle' as BotState, line: '', updatedAt: at, since: at, stale: false, with: null as With | null };
  });
  const history: HistoryEvent[] = [];
  for (const [short, state, line, ago, on] of PLAN) {
    const m = byShort.get(short);
    if (!m) continue;
    const b = bots.find((x) => x.botId === m.botId)!;
    b.state = state; b.line = line; b.updatedAt = now - ago * 60000; b.since = b.updatedAt;
    const target = on ? byShort.get(on) : undefined;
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
