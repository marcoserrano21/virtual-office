// Sample data for the public /demo route. Every status, line, time and usage number here
// is made up on purpose, and the demo says so on screen. Bot ids are replaced with
// sample-NN at build time, so no real id ships in the demo bundle.
import { TEAM, type BotState } from './team';
import type { Snapshot, HistoryEvent } from './api';
import { etMidnight } from './time';

const PLAN: [string, BotState, string, number][] = [
  // shortName, state, line, minutes ago
  ['Killua', 'working', 'Lining up the sprint plan', 3],
  ['Shikamaru', 'waiting', 'Needs a yes on the spec', 6],
  ['Lelouch', 'done', 'Quarter themes drafted', 9],
  ['Nami', 'working', 'Prepping a client call', 4],
  ['Erwin', 'working', 'Clearing the ops queue', 2],
  ['Izuku', 'working', 'Drafting a post', 5],
  ['Denji', 'waiting', 'Ready for review', 12],
  ['Hange', 'done', 'Thread summarized', 18],
  ['Nanami', 'error', 'Login expired', 7],
  ['Armin', 'working', 'Charting a trend', 1],
  ['Fern', 'working', 'Nudging spacing on cards', 8],
  ['Gojo', 'working', 'Timing a page transition', 10],
];

export function demoSnapshot(now = Date.now()): Snapshot {
  const byShort = new Map(TEAM.map((m) => [m.shortName, m]));
  const bots = TEAM.filter((m) => !m.lead).map((m) => ({ botId: m.botId, state: 'idle' as BotState, line: '', updatedAt: null as number | null, stale: false }));
  const history: HistoryEvent[] = [];
  for (const [short, state, line, ago] of PLAN) {
    const m = byShort.get(short);
    if (!m) continue;
    const b = bots.find((x) => x.botId === m.botId)!;
    b.state = state; b.line = line; b.updatedAt = now - ago * 60000;
    history.push({ botId: m.botId, state, from: state === 'working' ? 'idle' : 'working', line, at: b.updatedAt });
  }
  history.sort((a, b) => b.at - a.at);
  const today = {
    since: etMidnight(now),
    done: history.filter((h) => h.state === 'done').map((h) => h.botId),
    waiting: bots.filter((b) => b.state === 'waiting').map((b) => b.botId),
    error: history.filter((h) => h.state === 'error').map((h) => h.botId),
  };
  return {
    now,
    bots,
    history: history.slice(0, 10),
    today,
    historySince: now - 6 * 3600000,
    usage: { percentLeft: 64, resetsAt: now + 3 * 86400000, readAt: now - 20 * 60000 },
    feed: { lastPush: now - 60000, lastHeartbeat: now - 120000, watchingSince: now - 86400000, silentForMs: 60000, healthy: true },
  };
}
