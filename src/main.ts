import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style.css';
import { TEAM, STALE_WORKING_MS } from './team';
import { FLOOR } from './scene/layout';
import { setMaxAniso } from './scene/textures';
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
    document.fonts.load('600 64px Inter'),
    document.fonts.load('500 64px Inter'),
    document.fonts.load('400 64px Inter'),
    document.fonts.load('600 64px Fraunces'),
  ]).catch(() => undefined);

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(window.devicePixelRatio); // always native, never lowered
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  setMaxAniso(renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#efe6d8');

  // lights
  const hemi = new THREE.HemisphereLight('#fff4e4', '#b59a7e', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0dc', 2.0);
  sun.position.set(-8, 20, 10);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -21; sc.right = 21; sc.top = 17; sc.bottom = -17; sc.near = 1; sc.far = 60;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#dfe6ec', 0.35);
  fill.position.set(14, 10, -6);
  scene.add(fill);

  const world = buildWorld();
  scene.add(world.root);

  const agents = TEAM.map((m) => new BotAgent(m, world.root));
  agents.forEach((a) => world.root.add(a.root));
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
  addEventListener('resize', fitCamera);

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
  });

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
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const id = pick(e.clientX, e.clientY);
    tags.hovered = id;
    canvas.style.cursor = id ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => { tags.hovered = null; });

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
    if (sim.running) return;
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
  const clock = new THREE.Clock();
  let t = 0;
  let slowFrames = 0, frames = 0, shadowsOff = false;
  const loading = document.getElementById('loading')!;
  let shown = false;

  renderer.setAnimationLoop(() => {
    // Allow big steps so walks finish on time even on a slow machine.
    const dt = Math.min(clock.getDelta(), 0.5);
    t += dt;
    controls.update();
    world.tick(t, dt);
    for (const a of agents) {
      a.update(dt);
      const sm = world.laptopScreens.get(a.member.botId);
      if (sm) {
        const s = a.eff.state;
        const onDesk = !a.walking && (s === 'working' || s === 'waiting' || s === 'error');
        const want = onDesk ? (s === 'working' && !a.eff.stale ? 0.55 : 0.28) : a.isLead ? 0.3 : 0.0;
        if (sm.emissiveIntensity !== want || sm.userData.s !== s) {
          sm.emissive.set(s === 'error' ? '#c98270' : '#cfe0d6');
          sm.emissiveIntensity = want;
          sm.userData.s = s;
        }
      }
    }
    renderer.render(scene, camera);
    tags.update(camera, innerWidth, innerHeight, card.botId);
    if (!shown) { shown = true; loading.classList.add('done'); }

    // Perf fallback: drop shadows before ever touching resolution.
    if (!PERF_FIXED && !shadowsOff) {
      frames++;
      if (frames > 60) {
        if (dt > 1 / 28) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
        if (slowFrames > 90) {
          shadowsOff = true;
          renderer.shadowMap.enabled = false;
          sun.castShadow = false;
          scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
        }
      }
    }
  });
}

boot().catch((e) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'The office could not load. Try a refresh.';
});
