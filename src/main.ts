import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style.css';
import { TEAM, STALE_WORKING_MS } from './team';
import { FLOOR } from './scene/layout';
import { setTextureQuality } from './scene/textures';
import { BodyBatch } from './scene/bodies';
import { detectTier, FrameMonitor, TIERS, isMobileDevice, DEEP_IDLE_AFTER_MS, DEEP_IDLE_MS } from './perf';
import { buildWorld } from './scene/world';
import { BotAgent, type Effective } from './scene/agents';
import { fetchState, AuthError, type Snapshot } from './api';
import { Tags, Card, summaryText } from './ui';
import { Simulation } from './sim';

const params = new URLSearchParams(location.search);
const PERF_FIXED = params.get('perf') === 'fixed';
const POLL_MS = 15000;
const FRESH_DONE_MS = 2 * 60 * 1000;

async function boot() {
  // Fonts first so canvas lettering uses the real faces.
  await Promise.all([
    document.fonts.load('400 64px "Source Sans 3"'),
    document.fonts.load('600 64px "Source Sans 3"'),
    document.fonts.load('600 64px "Source Serif 4"'),
  ]).catch(() => undefined);

  // Quality tier: from the hardware, then trimmed by measured frame times.
  let tier = detectTier();
  let set = TIERS[tier];
  const mobile = isMobileDevice();
  let dprScale = 1;
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, mobile ? Math.min(set.dprCap, 1.25) : set.dprCap) * dprScale;
  document.documentElement.dataset.tier = tier;

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  // Default power preference: let laptops stay on the integrated GPU (quieter, cooler).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: set.antialias, powerPreference: 'default', stencil: false });
  renderer.setPixelRatio(pixelRatio());
  document.documentElement.dataset.dpr = String(renderer.getPixelRatio());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false; // contact shadows are painted into the floor instead
  setTextureQuality(Math.min(4, renderer.capabilities.getMaxAnisotropy()), set.rugPpu);

  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false; // updated once per drawn frame, by hand
  scene.background = new THREE.Color('#efe6d8');

  // lights
  const hemi = new THREE.HemisphereLight('#fff4e4', '#b59a7e', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0dc', 2.0);
  sun.position.set(-8, 20, 10);
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#dfe6ec', 0.35);
  fill.position.set(14, 10, -6);
  scene.add(fill);

  // Render loop state lives up here so early UI events can safely ask for a frame.
  const loading = document.getElementById('loading')!;
  let shown = false;
  let loopReady = false;
  let t = 0;
  let lastTick = performance.now();
  let lastDraw = 0;
  let busyUntil = 0;
  let raf = 0;
  let timer = 0;
  let onScreen = true;
  let prevBusy = false;

  const world = buildWorld();
  scene.add(world.root);

  const agents = TEAM.map((m) => new BotAgent(m, world.root));
  agents.forEach((a) => world.root.add(a.root));
  const bodies = new BodyBatch(agents.map((a) => a.avatar));
  scene.add(bodies.group);
  const byId = new Map(agents.map((a) => [a.member.botId, a]));
  const hitboxes = agents.map((a) => a.avatar.hitbox);

  // camera
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.45;
  controls.maxPolarAngle = 1.05;
  controls.minAzimuthAngle = -0.35;
  controls.maxAzimuthAngle = 1.0;
  controls.screenSpacePanning = false;
  controls.zoomSpeed = 0.8;
  controls.rotateSpeed = 0.6;

  const isPhone = () => innerWidth < 640;
  function fitCamera() {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h;
    // Phones get a taller fov so the office fills the portrait frame.
    camera.fov = isPhone() ? 34 : 30;
    camera.updateProjectionMatrix();
    // Phones look along the long side so the office runs top to bottom.
    const az = isPhone() ? 1.42 : 0.32;
    const polar = isPhone() ? 0.7 : 0.9;
    const target = new THREE.Vector3(0, 0, isPhone() ? 0.6 : 0.4);
    controls.minAzimuthAngle = isPhone() ? 0.75 : -0.35;
    controls.maxAzimuthAngle = isPhone() ? 1.55 : 1.0;
    // find the smallest distance that fits the floor corners (plus wall tops)
    const corners: THREE.Vector3[] = [];
    for (const x of [FLOOR.x0, FLOOR.x1]) for (const z of [FLOOR.z0, FLOOR.z1]) for (const y of [0, 3]) corners.push(new THREE.Vector3(x, y, z));
    const dir = new THREE.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
    const margin = isPhone() ? 0.98 : 0.92;
    let lo = 5, hi = 200;
    for (let i = 0; i < 40; i++) {
      const d = (lo + hi) / 2;
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const fits = corners.every((c) => {
        const p = c.clone().project(camera);
        return Math.abs(p.x) <= margin && Math.abs(p.y) <= margin * 0.88;
      });
      if (fits) hi = d; else lo = d;
    }
    const dist = hi;
    camera.position.copy(target).addScaledVector(dir, dist);
    controls.target.copy(target);
    controls.minDistance = dist * 0.35;
    controls.maxDistance = dist * 1.25;
    controls.update();
    renderer.setSize(w, h, false);
  }
  fitCamera();
  addEventListener('resize', () => { fitCamera(); kick(); });

  // keep panning on the floor
  controls.addEventListener('change', () => {
    const t = controls.target;
    const cx = THREE.MathUtils.clamp(t.x, -12, 12), cz = THREE.MathUtils.clamp(t.z, -8, 8);
    if (cx !== t.x || cz !== t.z) {
      const dx = cx - t.x, dz = cz - t.z;
      t.x = cx; t.z = cz;
      camera.position.x += dx; camera.position.z += dz;
    }
    t.y = 0;
    kick();
  });
  controls.addEventListener('start', () => kick(400));

  // UI
  const tags = new Tags(document.getElementById('tags')!, agents);
  const card = new Card(document.getElementById('card')!, () => undefined);
  const summary = document.getElementById('summary')!;
  const warn = document.getElementById('feed-warning')!;
  const simBtn = document.getElementById('sim-btn') as HTMLButtonElement;
  const simLabel = document.getElementById('sim-label')!;

  const refreshUI = () => {
    summary.textContent = summaryText(agents);
    if (card.botId) card.refresh(byId.get(card.botId)!);
  };

  // picking
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pick = (cx: number, cy: number): string | null => {
    ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hitboxes, false)[0];
    return hit ? (hit.object.userData.botId as string) : null;
  };
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 6) return;
    const id = pick(e.clientX, e.clientY);
    if (id) { card.open(byId.get(id)!); tags.hovered = e.pointerType === 'mouse' ? id : null; }
    else card.close();
    kick();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const id = pick(e.clientX, e.clientY);
    if (id !== tags.hovered) { tags.hovered = id; kick(); }
    canvas.style.cursor = id ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => { if (tags.hovered) { tags.hovered = null; kick(); } });

  // ---------- state ----------
  let real = new Map<string, Effective>();
  let first = true;
  const sim = new Simulation((id, eff, fresh) => {
    byId.get(id)?.apply(eff, { fresh });
    refreshUI();
  });

  const fromSnapshot = (s: Snapshot) => {
    const m = new Map<string, Effective>();
    for (const b of s.bots) m.set(b.botId, { state: b.state, line: b.line, updatedAt: b.updatedAt, stale: b.stale });
    return m;
  };
  const idle = (): Effective => ({ state: 'idle', line: '', updatedAt: null, stale: false });

  const applyReal = (instant: boolean, prev: Map<string, Effective>, serverNow: number) => {
    for (const a of agents) {
      const eff = real.get(a.member.botId) ?? idle();
      const was = prev.get(a.member.botId);
      const changed = !was || was.state !== eff.state || was.updatedAt !== eff.updatedAt || was.line !== eff.line || was.stale !== eff.stale;
      if (!changed && !instant) continue;
      const fresh = eff.state === 'done' && !!eff.updatedAt && serverNow - eff.updatedAt < FRESH_DONE_MS && (!was || was.updatedAt !== eff.updatedAt);
      a.apply(eff, { instant, fresh });
    }
    refreshUI();
  };

  let feedOk = true;
  let lastSnap: Snapshot | null = null;
  const showWarning = () => {
    let msg = '';
    if (!feedOk) msg = 'Status feed is not responding. Showing the last known state.';
    else if (lastSnap && !lastSnap.feed.healthy) msg = 'No status updates or heartbeat in 45+ min. The feed may be down.';
    warn.textContent = msg;
    warn.hidden = !msg;
  };

  const poll = async () => {
    if (document.hidden) return; // a hidden tab does no work; we catch up when it is shown
    try {
      const s = await fetchState();
      feedOk = true;
      lastSnap = s;
      const prev = real;
      real = fromSnapshot(s);
      world.usageBoard.draw(s.usage ? { percentLeft: s.usage.percentLeft, resetsAt: s.usage.resetsAt, readAt: s.usage.readAt } : null);
      if (!sim.running) applyReal(first, prev, s.now);
      first = false;
    } catch (e) {
      if (e instanceof AuthError) { location.href = '/login'; return; }
      feedOk = false;
      if (first) { first = false; agents.forEach((a) => a.apply(idle(), { instant: true })); refreshUI(); }
    }
    showWarning();
  };
  await poll();
  setInterval(poll, POLL_MS);
  // Mark working bots as stale locally between polls too.
  setInterval(() => {
    if (sim.running || document.hidden) return;
    const now = Date.now();
    for (const [id, e] of real) {
      if (e.state === 'working' && !e.stale && e.updatedAt && now - e.updatedAt > STALE_WORKING_MS) {
        e.stale = true;
        byId.get(id)?.apply({ ...e });
      }
    }
    refreshUI();
  }, 30000);

  // ---------- simulation ----------
  const startSim = () => {
    const cur = new Map<string, Effective>();
    agents.forEach((a) => cur.set(a.member.botId, { ...a.eff }));
    sim.start(cur);
    simLabel.hidden = false;
    simBtn.textContent = 'Stop simulation';
    simBtn.classList.add('secondary');
  };
  const stopSim = () => {
    sim.stop();
    simLabel.hidden = true;
    simBtn.textContent = 'Simulate work';
    simBtn.classList.remove('secondary');
    applyReal(false, new Map(), Date.now() + FRESH_DONE_MS * 10); // walk back to real state, no handoffs
  };
  simBtn.addEventListener('click', () => (sim.running ? stopSim() : startSim()));
  if (params.get('simulate') === '1') startSim();

  // Test hook for the screenshot script (only with ?perf=fixed). Read-only.
  if (PERF_FIXED) {
    const box3 = new THREE.Box3();
    const v = new THREE.Vector3();
    (window as unknown as { __office: unknown }).__office = {
      ready: () => shown,
      botRects: () => agents.map((a) => {
        box3.setFromObject(a.root);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < 8; i++) {
          v.set(i & 1 ? box3.max.x : box3.min.x, i & 2 ? box3.max.y : box3.min.y, i & 4 ? box3.max.z : box3.min.z).project(camera);
          const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
          x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
        }
        return { botId: a.member.botId, name: a.member.shortName, state: a.eff.state, walking: a.walking, x0, y0, x1, y1 };
      }),
    };
  }

  // ---------- loop ----------
  // Render on demand. While something moves (camera, people walking, a hover) we draw on
  // animation frames. Otherwise a slow timer redraws only what changes on its own (the
  // research screens, rack lights, the clock). Hidden or offscreen means no drawing at all.
  const monitor = new FrameMonitor(tier, (next, scale) => {
    tier = next;
    set = TIERS[next];
    dprScale = scale;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(innerWidth, innerHeight, false);
    document.documentElement.dataset.tier = tier;
    document.documentElement.dataset.dpr = String(renderer.getPixelRatio());
  });

  const paused = () => document.hidden || !onScreen;

  const updateScreens = () => {
    let changed = false;
    for (const a of agents) {
      const s = a.eff.state;
      const onDesk = !a.walking && (s === 'working' || s === 'waiting' || s === 'error');
      const want = onDesk ? (s === 'working' && !a.eff.stale ? 0.55 : 0.28) : a.isLead ? 0.3 : 0.0;
      if (world.setScreen(a.isLead ? 'marco' : a.member.botId, want, s === 'error')) changed = true;
    }
    return changed;
  };

  const draw = () => {
    updateScreens();
    scene.updateMatrixWorld();
    bodies.sync();
    renderer.render(scene, camera);
    tags.update(camera, innerWidth, innerHeight, card.botId);
    if (!shown) { shown = true; loading.classList.add('done'); }
  };

  /** Advance the clock. Large gaps (after a pause) are clamped so nobody teleports. */
  const step = (now: number, maxDt: number) => {
    const dt = Math.min((now - lastTick) / 1000, maxDt);
    lastTick = now;
    t += dt;
    let walking = false;
    for (const a of agents) if (a.update(dt)) walking = true;
    return walking;
  };

  const frame = (now: number) => {
    raf = 0;
    if (paused()) return;
    const moving = controls.update();
    const walking = step(now, 0.5);
    const busy = moving || walking || now < busyUntil;
    // keep the frame cap on low-end devices
    const minGap = 1000 / set.fpsCap - 2;
    if (now - lastDraw >= minGap) {
      if (prevBusy && !PERF_FIXED) monitor.sample(now - lastDraw);
      world.ambient(t);
      draw();
      lastDraw = now;
    }
    prevBusy = busy;
    if (busy) raf = requestAnimationFrame(frame);
    else scheduleAmbient();
  };

  const ambientTick = () => {
    timer = 0;
    if (paused()) return;
    const now = performance.now();
    const walking = step(now, 0.5);
    if (walking || now < busyUntil) { kick(); return; }
    world.ambient(t);
    draw();
    lastDraw = now;
    scheduleAmbient();
  };
  function scheduleAmbient() {
    if (timer || raf || paused()) return;
    const deep = performance.now() - busyUntil > DEEP_IDLE_AFTER_MS;
    timer = window.setTimeout(ambientTick, deep ? Math.max(DEEP_IDLE_MS, set.ambientMs) : set.ambientMs);
  }
  /** Wake the loop up for at least ms of smooth frames. */
  function kick(ms = 250) {
    const now = performance.now();
    busyUntil = Math.max(busyUntil, now + ms);
    if (!loopReady || paused() || raf) return;
    if (timer) { clearTimeout(timer); timer = 0; }
    if (now - lastTick > 100) lastTick = now - 16; // coming back from idle: no big jump
    prevBusy = false;
    raf = requestAnimationFrame(frame);
  }
  BotAgent.wake = () => kick();
  world.usageBoard.onDraw = () => kick();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      raf = 0; timer = 0;
    } else {
      poll();
      kick(500);
    }
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      const vis = entries[entries.length - 1].isIntersecting;
      if (vis === onScreen) return;
      onScreen = vis;
      if (vis) kick(500);
      else { if (raf) cancelAnimationFrame(raf); if (timer) clearTimeout(timer); raf = 0; timer = 0; }
    }).observe(canvas);
  }
  loopReady = true;
  // first frames: enough to measure the device before settling down
  kick(PERF_FIXED ? 300 : 1200);
}

boot().catch((e) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'The office could not load. Try a refresh.';
});
