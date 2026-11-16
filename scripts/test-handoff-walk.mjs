// 1.8.0: Simulate work end to end, in memory, on a fake clock: the real Simulation, the real
// gathering planner, the real agents and the crowd rules, stepped at 60 Hz like main.ts.
// Checks the screenshot suite's "with field" scenario: a meeting, then Yor walks a handoff
// to Killua with all 27 bots busy. She must arrive in under 30 s, without walking through anyone.
// Run: npm run test:handoff
import assert from 'node:assert/strict';

// ---- fake clock (before anything schedules a timer) ----
let clock = Date.UTC(2026, 10, 16, 15, 0, 0);
const timers = new Map(); let tid = 1;
const realNow = Date.now;
Date.now = () => clock;
globalThis.setTimeout = (fn, ms = 0) => { const id = tid++; timers.set(id, { at: clock + ms, fn, every: 0 }); return id; };
globalThis.setInterval = (fn, ms) => { const id = tid++; timers.set(id, { at: clock + ms, fn, every: ms }); return id; };
globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };
function advance(ms) {
  const end = clock + ms;
  for (;;) {
    let next = null;
    for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
    if (!next) break;
    const [id, t] = next; clock = t.at;
    if (t.every) t.at += t.every; else timers.delete(id);
    t.fn();
  }
  clock = end;
}

const THREE = await import('three');
const { TEAM, byKey } = await import('../src/team.ts');
const { steer } = await import('../src/scene/crowd.ts');
const { BotAgent } = await import('../src/scene/agents.ts');
const { Simulation } = await import('../src/sim.ts');
const { planGatherings } = await import('../src/with.ts');
const { visitSpot } = await import('../src/scene/layout.ts');

const world = new THREE.Group();
const agents = TEAM.map((m) => new BotAgent(m, world));
const byId = new Map(agents.map((a) => [a.member.botId, a]));
for (const a of agents) a.apply({ state: 'idle', line: '', updatedAt: null, stale: false }, { instant: true });
BotAgent.respreadBreaks(agents);
const VISUAL_ORDER = agents.filter((a) => !a.isLead).map((a) => a.member.botId);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sim = new Simulation((id, eff, fresh) => {
  const plan = planGatherings(sim.states, VISUAL_ORDER);
  byId.get(id)?.apply(eff, { fresh, gather: plan.get(id) ?? null });
  for (const a of agents) {
    if (a.isLead || a.member.botId === id) continue;
    const g = plan.get(a.member.botId) ?? null;
    if (!same(a.gatherPlan, g)) a.apply(a.eff, { gather: g });
  }
});

const crowd = agents.map((a) => a.body);
const pairs = new Map();
const stats = { frames: 0, touch: 0, overlap: 0, minD: Infinity };
const HZ = +(process.env.HZ || 60);
function frames(seconds, until) {
  for (let f = 0; f < seconds * HZ; f++) {
    const dt = 1 / HZ;
    advance(1000 / HZ);
    BotAgent.stepAll(agents, crowd, dt);
    stats.frames++;
    let touched = false, over = false;
    for (let i = 0; i < agents.length; i++) for (let j = i + 1; j < agents.length; j++) {
      if (!agents[i].walking && !agents[j].walking) continue;
      const p = agents[i].root.position, q = agents[j].root.position;
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < stats.minD) stats.minD = d;
      if (d < 0.4) touched = true;
      if (d < 0.3) { over = true; if (process.env.TRACE) pairs.set(`${agents[i].member.key}~${agents[j].member.key}@${p.x.toFixed(1)},${p.z.toFixed(1)}`, (pairs.get(`${agents[i].member.key}~${agents[j].member.key}@${p.x.toFixed(1)},${p.z.toFixed(1)}`) || 0) + 1); }
    }
    if (touched) stats.touch++;
    if (over) stats.overlap++;
    if (until && until()) return (f + 1) / HZ;
  }
  return null;
}
const gatherings = () => agents.filter((a) => a.gatherPlan).map((a) => ({ id: a.member.botId, ...a.gatherPlan, walking: a.walking }));

const cur = new Map(); agents.forEach((a) => cur.set(a.member.botId, { ...a.eff }));
sim.start(cur);
frames(14);
sim.meet('lelouch');
const seatedIn = frames(36, () => gatherings().filter((g) => g.kind === 'meeting' && !g.walking).length >= 4);
const yor = byKey('yor').botId;
const busy = agents.filter((a) => !a.isLead && a.walking).length;
sim.handoff('yor');
const t0 = clock;
frames(1.2);
const visit = gatherings().find((g) => g.kind === 'visit' && g.id === yor);
const yorA = byId.get(yor);
const target = visit && visitSpot(visit.host, visit.slot)?.pos;
// arrived = standing on the visit spot, not just "not walking" (a queued walk is not walking yet)
let lastLog = 0;
const walkS = frames(60, () => { if (process.env.TRACE && clock - lastLog >= 1000) { lastLog = clock; const p = yorA.root.position, b = yorA.body; const near = agents.filter((o) => o !== yorA && Math.hypot(o.root.position.x - p.x, o.root.position.z - p.z) < 1).map((o) => `${o.member.key}${o.walking ? '*' : ''}@${o.root.position.x.toFixed(1)},${o.root.position.z.toFixed(1)}`); const gp = yorA.gatherPlan; const vs = gp && gp.kind === 'visit' ? visitSpot(gp.host, gp.slot)?.pos : null; console.log(((clock - t0) / 1000).toFixed(0), JSON.stringify(gp), vs && vs.x.toFixed(2) + ',' + vs.z.toFixed(2), yorA.eff.state, p.x.toFixed(2), p.z.toFixed(2), 'walk', yorA.walking, 'spd', b.speed.toFixed(2), 'side', b.side.toFixed(2), 'wait', b.wait.toFixed(1), 'pass', b.pass.toFixed(1), 'room', b.room.toFixed(2), near.join(' ')); } return !yorA.walking && target && Math.hypot(yorA.root.position.x - target.x, yorA.root.position.z - target.z) < 0.05; });
const total = walkS == null ? null : (clock - t0) / 1000;
sim.stop();
Date.now = realNow;
const res = { meetingSeatedAfterS: seatedIn, walkersWhenHandoffStarted: busy, yorVisit: !!visit, yorArrivedAfterS: total, frames: stats.frames, brushing: stats.touch, overlapping: stats.overlap, closest: +stats.minD.toFixed(2) };
console.log(JSON.stringify(res));
if (process.env.TRACE) console.log([...pairs].sort((a, b) => b[1] - a[1]).slice(0, 15));
assert.ok(seatedIn != null, 'meeting seated');
assert.ok(visit, 'Yor got a visit plan');
assert.ok(total != null && total < 30, `Yor arrived after ${total} s`);
assert.ok(stats.overlap <= stats.frames * 0.01, `overlapping ${stats.overlap}/${stats.frames}`);
assert.ok(stats.minD >= 0.25, `closest ${stats.minD.toFixed(2)}`);
console.log('handoff walk: all passed');
