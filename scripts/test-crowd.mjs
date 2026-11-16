// 1.8.0 unit tests: personal space (crowd.ts), where everyone is placed (layout.ts and
// agents.ts), Yor at the front desk, and ambient strolls (ambient-life.ts).
// Run: node --experimental-transform-types --import ./scripts/lib/ts-hooks.mjs scripts/test-crowd.mjs
// No browser and no network. Everything here is local and simulated in memory.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TEAM, byKey } from '../src/team.ts';
import { steer, crowdBody, GAP, BODY_R } from '../src/scene/crowd.ts';
import { AmbientLife, lcg } from '../src/scene/ambient-life.ts';
import {
  SEATS, MARCO_SEAT, BREAK_SPOTS, KILLUA_SPOT, RECEPTION_SPOT, MEETING_SEATS, handoffSpot, visitSpot, YOR_ID, KILLUA_ID,
} from '../src/scene/layout.ts';
import { BotAgent } from '../src/scene/agents.ts';

let fails = 0, n = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const id = (k) => byKey(k).botId;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------- 1. every place a bot can stop is at least a body gap from every other ----------
const spots = [];
for (const [bot, s] of SEATS) spots.push({ name: `desk:${byKeyName(bot)}`, p: s.pos });
spots.push({ name: 'marco', p: MARCO_SEAT.pos });
BREAK_SPOTS.forEach((s, i) => spots.push({ name: `break${i}:${s.area}`, p: s.pos }));
spots.push({ name: 'killua-chair', p: KILLUA_SPOT.pos }, { name: 'reception', p: RECEPTION_SPOT.pos });
MEETING_SEATS.forEach((s, i) => spots.push({ name: `meeting${i}`, p: s.pos }));
for (let i = 0; i < 6; i++) spots.push({ name: `handoff${i}`, p: handoffSpot(i).pos });
const hosts = [...SEATS.keys()];
for (const h of hosts) for (let i = 0; i < 6; i++) { const v = visitSpot(h, i); if (v) spots.push({ name: `visit:${byKeyName(h)}:${i}`, p: v.pos }); }
function byKeyName(botId) { return TEAM.find((m) => m.botId === botId)?.key ?? botId; }

t(`every stop spot is at least ${GAP} apart (${spots.length} spots)`, () => {
  const bad = [];
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    const d = dist(spots[i].p, spots[j].p);
    if (d < GAP - 1e-6) bad.push(`${spots[i].name}~${spots[j].name}=${d.toFixed(2)}`);
  }
  assert.deepEqual(bad, []);
});
t('visitor queues never land on another visitor, even past three', () => {
  for (const h of hosts) {
    const ps = [0, 1, 2, 3, 4, 5].map((i) => visitSpot(h, i)?.pos).filter(Boolean);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) assert.ok(dist(ps[i], ps[j]) >= GAP - 1e-6, `${byKeyName(h)} ${i}/${j}`);
  }
});

// ---------- 2. the crowd rules on their own ----------
/** Point walkers along straight lines, with the same rail + eased sidestep idea as BotAgent. */
function runLines(lines, seconds, useCrowd = true) {
  const bodies = lines.map((_, i) => crowdBody(i));
  const st = lines.map((l) => ({ rail: { ...l.from }, ox: 0, oz: 0, done: false }));
  let minD = Infinity;
  for (let f = 0; f < seconds * 60; f++) {
    const dt = 1 / 60;
    lines.forEach((l, i) => {
      const b = bodies[i], s = st[i];
      const dx = l.to.x - s.rail.x, dz = l.to.z - s.rail.z, d = Math.hypot(dx, dz);
      b.walking = !s.done; b.hx = d ? dx / d : 0; b.hz = d ? dz / d : 0;
      const fromStart = Math.hypot(s.rail.x - l.from.x, s.rail.z - l.from.z);
      b.room = Math.min(1, Math.min(fromStart, d) / 0.55);
      b.x = s.rail.x + s.ox; b.z = s.rail.z + s.oz;
    });
    if (useCrowd) steer(bodies, dt); else bodies.forEach((b) => { b.speed = 1; b.side = 0; });
    lines.forEach((l, i) => {
      const b = bodies[i], s = st[i];
      if (s.done) return;
      const dx = l.to.x - s.rail.x, dz = l.to.z - s.rail.z, d = Math.hypot(dx, dz);
      const step = 1.7 * dt * b.speed;
      if (d <= step) { s.rail = { ...l.to }; s.done = true; s.ox = s.oz = 0; } else { s.rail.x += (dx / d) * step; s.rail.z += (dz / d) * step; }
      const k = Math.min(1, 5 * dt);
      s.ox += (-b.hz * b.side - s.ox) * k; s.oz += (b.hx * b.side - s.oz) * k;
    });
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const a = { x: st[i].rail.x + st[i].ox, z: st[i].rail.z + st[i].oz }, b = { x: st[j].rail.x + st[j].ox, z: st[j].rail.z + st[j].oz };
      if (!st[i].done || !st[j].done) minD = Math.min(minD, dist(a, b));
    }
  }
  return { minD, done: st.every((s) => s.done) };
}
t('two bots meeting head on in an aisle pass with a body gap', () => {
  const r = runLines([{ from: { x: -6, z: 2.5 }, to: { x: 6, z: 2.5 } }, { from: { x: 6, z: 2.5 }, to: { x: -6, z: 2.5 } }], 12);
  const off = runLines([{ from: { x: -6, z: 2.5 }, to: { x: 6, z: 2.5 } }, { from: { x: 6, z: 2.5 }, to: { x: -6, z: 2.5 } }], 12, false);
  assert.ok(r.done, 'both arrive');
  assert.ok(off.minD < 0.05, 'without the crowd they walk through each other');
  assert.ok(r.minD >= GAP * 0.9, `closest ${r.minD.toFixed(2)}`);
});
t('a bot behind a slower line keeps its distance and still arrives', () => {
  const r = runLines([{ from: { x: 0, z: -6.2 }, to: { x: 6, z: -6.2 } }, { from: { x: -0.3, z: -6.2 }, to: { x: 6.6, z: -6.2 } }], 10);
  assert.ok(r.done);
  assert.ok(r.minD >= 0.25, `closest ${r.minD.toFixed(2)}`); // they start 0.3 apart; it must not close in
});
t('a crossing at a gap resolves without a deadlock', () => {
  const r = runLines([{ from: { x: -10.1, z: -3 }, to: { x: -10.1, z: 4 } }, { from: { x: -14, z: 2.5 }, to: { x: -6, z: 2.5 } }, { from: { x: -6, z: 2.4 }, to: { x: -14, z: 2.4 } }], 14);
  assert.ok(r.done, 'everyone arrives');
  assert.ok(r.minD >= BODY_R, `closest ${r.minD.toFixed(2)}`);
});
t('nobody waits forever: a blocked walker squeezes by after its patience runs out', () => {
  // two walkers pointed at each other's start with no room to drift (room 0 the whole way)
  const a = crowdBody(0), b = crowdBody(1);
  Object.assign(a, { x: 0, z: 0, hx: 1, hz: 0, walking: true, room: 0 });
  Object.assign(b, { x: 0.4, z: 0, hx: 1, hz: 0, walking: false });
  let passed = false;
  for (let f = 0; f < 200; f++) { steer([a, b], 1 / 60); if (a.pass > 0) passed = true; }
  assert.ok(passed || a.speed > 0.3, 'it moves again');
});

// ---------- 3. the real agents: placement, the morning rush, and back to the break ----------
const world = new THREE.Group();
const agents = TEAM.map((m) => new BotAgent(m, world));
const byId = new Map(agents.map((a) => [a.member.botId, a]));
const idle = { state: 'idle', line: '', updatedAt: null, stale: false };
for (const a of agents) a.apply({ ...idle }, { instant: true });
BotAgent.respreadBreaks(agents); // main.ts does this after every first placement

t('Yor stands at the front desk, facing the doors, when she has no real work', () => {
  const y = byId.get(YOR_ID);
  assert.equal(y.breakArea, 'Reception');
  assert.ok(dist(y.root.position, RECEPTION_SPOT.pos) < 1e-6);
  assert.equal(y.avatar.pose, 'greet');
});
t('Killua keeps his own armchair', () => assert.equal(byId.get(KILLUA_ID).breakArea, 'Killua Office'));
t('idle active bots are on a break (never at a desk), across lounge, cafe and library', () => {
  const active = agents.filter((a) => !a.isLead && !a.member.scenery);
  assert.ok(active.every((a) => a.breakArea), active.filter((a) => !a.breakArea).map((a) => a.member.key).join(','));
  const areas = new Set(agents.map((a) => a.breakArea).filter(Boolean));
  for (const area of ['Lounge', 'Cafe', 'Library', 'Reception']) assert.ok(areas.has(area), `someone in ${area}`);
});
t('about half the scenery sits at its own desk as decor, never with a bright screen state', () => {
  const sc = agents.filter((a) => a.member.scenery);
  const atDesk = sc.filter((a) => a.atDesk);
  assert.ok(atDesk.length >= Math.floor(sc.length / 2) - 1 && atDesk.length <= Math.ceil(sc.length / 2) + 1, `${atDesk.length}/${sc.length}`);
  assert.ok(atDesk.every((a) => a.sceneryAtDesk && a.eff.state === 'idle'));
  assert.ok(atDesk.every((a) => a.avatar.pose === 'busy'), 'quiet desk loop');
});
t('first load with most bots at work: the ones on a break still reach the library', () => {
  // the real first load: every bot claimed a spot when built, then most went to a desk
  const active = agents.filter((a) => !a.isLead && !a.member.scenery);
  const workers = new Set(active.slice(0, Math.ceil(active.length / 2)));
  const busy = { state: 'working', line: 'Simulated', updatedAt: Date.now(), stale: false };
  for (const a of agents) a.apply(workers.has(a) ? { ...busy } : { ...idle }, { instant: true });
  BotAgent.respreadBreaks(agents);
  const onBreak = agents.filter((a) => a.breakArea && !['Reception', 'Killua Office'].includes(a.breakArea));
  const areas = new Set(onBreak.map((a) => a.breakArea));
  assert.ok(onBreak.length >= 8, `${onBreak.length} on a break`);
  for (const area of ['Lounge', 'Cafe', 'Library']) assert.ok(areas.has(area), `someone in ${area} (${[...areas].join(', ')})`);
  for (const a of agents) a.apply({ ...idle }, { instant: true });
  BotAgent.respreadBreaks(agents);
});
t('nobody stands on anybody at the start', () => {
  const ps = agents.map((a) => ({ k: a.member.key, x: a.root.position.x, z: a.root.position.z }));
  const bad = [];
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (dist(ps[i], ps[j]) < GAP - 1e-6) bad.push(`${ps[i].k}~${ps[j].k}`);
  assert.deepEqual(bad, []);
});

/** Step every agent at 60 Hz, like main.ts does, and measure the closest two bodies get. */
function run(seconds, useCrowd = true) {
  const crowd = agents.map((a) => a.body);
  let minD = Infinity, touchFrames = 0, overlapFrames = 0, frames = 0;
  for (let f = 0; f < seconds * 60; f++) {
    const dt = 1 / 60;
    if (useCrowd && agents.some((a) => a.walking)) steer(crowd, dt);
    else if (!useCrowd) crowd.forEach((b) => { b.speed = 1; b.side = 0; });
    for (const a of agents) a.update(dt);
    frames++;
    let touched = false, overlapped = false;
    for (let i = 0; i < agents.length; i++) for (let j = i + 1; j < agents.length; j++) {
      if (!agents[i].walking && !agents[j].walking) continue;
      const d = dist(agents[i].root.position, agents[j].root.position);
      if (d < minD) minD = d;
      if (d < 0.4) touched = true; // close enough for sleeves to brush (shoulders are about 0.5 wide)
      if (d < 0.3) overlapped = true; // bodies would start to pass into each other
    }
    if (touched) touchFrames++;
    if (overlapped) overlapFrames++;
    if (!agents.some((a) => a.walking)) break;
  }
  return { minD, touchFrames, overlapFrames, frames, stillWalking: agents.filter((a) => a.walking).map((a) => a.member.key) };
}
const now = Date.now();
const working = { state: 'working', line: 'Simulated', updatedAt: now, since: now, stale: false };
let rush;
t('morning rush: everyone heads to a desk at once, nobody walks through anybody, nobody gets stuck', () => {
  for (const a of agents) if (!a.isLead) a.apply({ ...working });
  rush = run(90);
  assert.deepEqual(rush.stillWalking, [], 'all arrived');
  assert.ok(agents.filter((a) => !a.isLead).every((a) => a.atDesk), 'all at desks');
  assert.ok(rush.minD >= 0.25, `closest ${rush.minD.toFixed(2)}`);
  assert.ok(rush.overlapFrames <= rush.frames * 0.01, `overlapping in ${rush.overlapFrames}/${rush.frames} frames`);
  assert.ok(rush.touchFrames <= rush.frames * 0.05, `brushing in ${rush.touchFrames}/${rush.frames} frames`);
});
let back;
t('end of the day: everyone walks back to a break spot with the same personal space', () => {
  for (const a of agents) if (!a.isLead) a.apply({ ...idle });
  back = run(90);
  assert.deepEqual(back.stillWalking, []);
  assert.equal(byId.get(YOR_ID).breakArea, 'Reception', 'Yor back at the front desk');
  assert.ok(back.minD >= 0.25, `closest ${back.minD.toFixed(2)}`);
  assert.ok(back.overlapFrames <= back.frames * 0.01, `overlapping in ${back.overlapFrames}/${back.frames} frames`);
  assert.ok(back.touchFrames <= back.frames * 0.05, `brushing in ${back.touchFrames}/${back.frames} frames`);
});
t('baseline without personal space touches far more (shows the fix is doing the work)', () => {
  for (const a of agents) if (!a.isLead) a.apply({ ...working });
  const off = run(90, false);
  for (const a of agents) if (!a.isLead) a.apply({ ...idle });
  run(90);
  console.log(`      with personal space: rush brushing ${rush.touchFrames}/${rush.frames} frames, overlapping ${rush.overlapFrames}, closest ${rush.minD.toFixed(2)}; back ${back.touchFrames}/${back.frames}, ${back.overlapFrames}, ${back.minD.toFixed(2)}`);
  console.log(`      without (1.7.4 behavior): rush brushing ${off.touchFrames}/${off.frames} frames, overlapping ${off.overlapFrames}, closest ${off.minD.toFixed(2)}`);
  assert.ok(off.overlapFrames > 10 * Math.max(1, rush.overlapFrames), `without ${off.overlapFrames} vs with ${rush.overlapFrames}`);
});

t('real work still wins: Yor working goes to her Clients desk, idle brings her back', () => {
  const y = byId.get(YOR_ID);
  y.apply({ ...working });
  run(30);
  assert.ok(y.atDesk && dist(y.root.position, SEATS.get(YOR_ID).pos) < 1e-6);
  y.apply({ ...idle });
  run(30);
  assert.equal(y.breakArea, 'Reception');
});
t('strolls: an idle bot changes break area; Yor, Killua and working bots never stroll', () => {
  const lev = byId.get(id('levi'));
  const before = lev.breakArea;
  assert.ok(lev.stroll(() => 0), 'stroll started');
  run(40);
  assert.ok(lev.breakArea && lev.breakArea !== before, `${before} -> ${lev.breakArea}`);
  assert.equal(byId.get(YOR_ID).stroll(() => 0), false);
  assert.equal(byId.get(KILLUA_ID).stroll(() => 0), false);
  const g = byId.get(id('gojo'));
  g.apply({ ...working }); run(30);
  assert.equal(g.stroll(() => 0), false);
  assert.equal(g.eff.state, 'working', 'status untouched');
  g.apply({ ...idle }); run(30);
});
t('strolls never change a status line or state', () => {
  const snap = agents.map((a) => JSON.stringify(a.eff));
  for (const a of agents) a.stroll(() => 0.5);
  run(60);
  assert.deepEqual(agents.map((a) => JSON.stringify(a.eff)), snap);
});
t('handoffs past three at one desk queue up instead of stacking', () => {
  const host = id('killua');
  const reports = agents.filter((a) => a.member.reportsTo === 'killua' && !a.member.scenery).slice(0, 5);
  for (const a of reports) a.apply({ state: 'working', line: 'x', updatedAt: now, stale: false, with: { mode: 'handoff', ids: [host] } }, { gather: { kind: 'visit', host, slot: reports.indexOf(a) } });
  run(40);
  const ps = reports.map((a) => a.root.position);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) assert.ok(dist(ps[i], ps[j]) >= GAP - 1e-6, `${i}/${j}`);
  for (const a of reports) a.apply({ ...idle }, { gather: null });
  run(60);
});

// ---------- 4. the stroll scheduler ----------
t('ambient life: nothing while not allowed, a settle wait, then at most one stroll per gap', () => {
  let calls = 0;
  const cast = [{ walking: false, stroll: () => { calls++; return true; } }];
  const life = new AmbientLife(cast, { minGapMs: 1000, maxGapMs: 1000, settleMs: 500, maxWalkers: 1 }, lcg(1));
  assert.equal(life.tick(0, false), false);
  assert.equal(life.tick(100, true), false, 'first allowed tick only starts the settle timer');
  assert.equal(life.tick(400, true), false);
  assert.equal(life.tick(700, true), true);
  assert.equal(life.tick(1200, true), false, 'gap');
  assert.equal(life.tick(1800, true), true);
  assert.equal(calls, 2);
  cast[0].walking = true;
  assert.equal(life.tick(5000, true), false, 'too many walkers');
  assert.equal(life.tick(9000, false), false, 'turned off');
});

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exitCode = 1;
