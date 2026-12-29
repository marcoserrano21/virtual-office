import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TEAM, ROSTER, NON_OPERATIONAL_IDS, isActiveBot } from './team';
import { STALE_WORKING_MS, validTs } from './freshness';
import { FLOOR, ZONES, TVS, SEATS, LOBBY, OFFICES } from './scene/layout';
import { setTextureQuality } from './scene/textures';
import { BodyBatch } from './scene/bodies';
import { ChibiGlbSwap } from './scene/model-registry';
import { Avatar } from './scene/bot';
import { detectTier, FrameMonitor, TIERS, isMobileDevice, pixelRatioFor, DEEP_IDLE_AFTER_MS, DEEP_IDLE_MS } from './perf';
import { buildWorld, pause } from './scene/world';
import { BotAgent, type Effective } from './scene/agents';
import { MarcoControl } from './scene/marco-control';
import { FirstPerson } from './scene/first-person';
import { AmbientLife, DESKTOP_LIFE, PHONE_LIFE } from './scene/ambient-life';
import { fetchState, AuthError, QuotaError, type Snapshot } from './api';
import { POLL_MS, clearQuotaCircuit, nextDelay, openQuotaCircuit, quotaRetryAt, readQuotaCircuit } from './autosync';
import { PollLeader } from './poll-leader';
import { Tags, Card, uiFlags, filterOfAgent } from './ui';
import { Simulation } from './sim';
import { planGatherings, parseWith, formatWith, type Gathering, type With } from './with';
import { Lighting, type LightMode } from './scene/lighting';
import { DoneGlow, WaitMarkers } from './scene/effects';
import { Hud, type Filter } from './ui/hud';
import { officeNow, setServerClock, withoutLeads, onFetch, FETCH_START, type FetchStatus } from './status-view';
import { prefs } from './prefs';
import { etHour } from './time';
import { SITE_NAME, HOOK, DEMO_BANNER } from './copy';
import { bootErrorMessage, classifyBootError, reportBootError } from './boot-error';
import type { Sound } from './sound';

const params = new URLSearchParams(location.search);
const PERF_FIXED = params.get('perf') === 'fixed';
/** How far the view target may wander from the middle of the floor. */
const MAX_TARGET_RADIUS = 13;
const FRESH_DONE_MS = 2 * 60 * 1000;
/** The public /demo build runs on made-up sample data only. */
const DEMO = import.meta.env.MODE === 'demo';
/** 1.8.0: the first poll reuses the request boot.ts started while the 3D code downloaded. */
function takeFirstState(): Promise<Snapshot> {
  const p = window.__voFirstState;
  window.__voFirstState = undefined;
  return p ?? fetchState();
}
/** Quiet hours for sound, ET: no chime and no room tone. */
const quietHours = () => { const h = etHour(Date.now()); return h >= 22 || h < 8; };

const mark = (n: string) => { try { performance.mark('vo:' + n); } catch { /* old browsers */ } };

async function boot() {
  mark('boot');
  uiFlags.demo = DEMO;
  document.title = DEMO ? `${SITE_NAME} · demo` : SITE_NAME;
  document.getElementById('site-name')!.textContent = SITE_NAME;
  document.getElementById('hook')!.textContent = HOOK;
  if (DEMO) {
    const b = document.getElementById('demo-banner')!;
    b.textContent = DEMO_BANNER;
    b.hidden = false;
    document.documentElement.dataset.demo = '1';
  }
  let reduce = prefs.reduceMotion;
  document.documentElement.dataset.reduceMotion = reduce ? '1' : '0';
  // Fonts first so canvas lettering uses the real faces.
  await Promise.all([
    document.fonts.load('400 64px Satoshi'),
    document.fonts.load('500 64px Satoshi'),
    document.fonts.load('600 64px Satoshi'),
    document.fonts.load('700 64px Satoshi'),
  ]).catch(() => undefined);
  mark('fonts');

  // Quality tier: from the hardware, then trimmed by measured frame times.
  let tier = detectTier();
  let set = TIERS[tier];
  const mobile = isMobileDevice();
  let dprScale = 1;
  // Still pictures use a sharper buffer. Motion (orbit, walking, Simulate work) stays on the cheap cap.
  let stillSharp = false;
  const pixelRatio = (still = stillSharp) => pixelRatioFor({
    device: window.devicePixelRatio || 1,
    settings: set,
    mobile,
    still,
    dprScale,
  });
  document.documentElement.dataset.tier = tier;

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  // 3.10.2: name WebGL failure honestly instead of a generic load error.
  // Probe on a throwaway canvas so the real canvas stays untouched.
  {
    const probe = document.createElement('canvas');
    const ok = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (!ok) {
      const err = new Error('WebGL context unavailable');
      err.name = 'WebGLUnavailableError';
      throw err;
    }
  }
  // Default power preference: let laptops stay on the integrated GPU (quieter, cooler).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: set.antialias, powerPreference: 'default', stencil: false });
  // Browsers silently shrink a drawing buffer past the GPU's limits, which leaves part of a very wide
  // window unpainted, so the ratio never asks for more pixels than the GPU can hold.
  const gl = renderer.getContext();
  const maxDim = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, (gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array)[0], 8192);
  const applyPixels = (still: boolean) => {
    stillSharp = still;
    const next = Math.max(0.5, Math.min(pixelRatio(still), Math.floor(maxDim / Math.max(innerWidth, innerHeight, 1) * 100) / 100));
    const changed = Math.abs(renderer.getPixelRatio() - next) >= 0.02;
    if (changed) {
      renderer.setPixelRatio(next);
      renderer.setSize(innerWidth, innerHeight, false);
    }
    document.documentElement.dataset.dpr = String(renderer.getPixelRatio());
    document.documentElement.dataset.sharp = still ? '1' : '0';
  };
  applyPixels(false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false; // contact shadows are painted into the floor instead
  setTextureQuality(Math.min(set.aniso, renderer.capabilities.getMaxAnisotropy()), set.rugPpu, set.artPx, {
    screen: set.screen, tv: set.tv, usage: set.usage,
  });
  Avatar.ambientOn = set.ambientLoops;

  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false; // updated once per drawn frame, by hand
  scene.background = new THREE.Color('#f1ebe1');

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

  mark('renderer');
  const world = await buildWorld();
  scene.add(world.root);
  mark('world');

  // Time-of-day lighting (America/New_York). Tests pin it so screenshots stay identical.
  const lighting = new Lighting({ hemi, sun, fill, scene, renderer, sky: world.lightMats.sky, shade: world.lightMats.shade }, PERF_FIXED);
  // 2.3 Phase 3 (Marco, Dec 7): the page chrome follows the shared theme (src/theme.ts), not the room lights.
  const forcedLight = params.get('light');
  const startMode: LightMode = forcedLight === 'night' || forcedLight === 'day' || forcedLight === 'auto' ? forcedLight : PERF_FIXED ? 'day' : prefs.light;
  lighting.onTheme = (night) => world.setFloorLabels(night);
  lighting.setMode(startMode, true);
  let lastLight = performance.now();

  // In-world effects: the done glow and the waiting-on-Marco bubbles.
  const glow = new DoneGlow();
  const markers = new WaitMarkers(TEAM.length);
  scene.add(glow.mesh, markers.mesh);

  const agents = TEAM.map((m) => new BotAgent(m, world.root));
  agents.forEach((a) => world.root.add(a.root));
  const bodies = new BodyBatch(agents.map((a) => a.avatar));
  scene.add(bodies.group);
  // Blender GLB chibi swap (Dec 29): nearest characters render as GLB,
  // procedural instanced body is the fallback + distance LOD.
  const chibiGlb = new ChibiGlbSwap(agents.map((a) => a.avatar), bodies);
  const byId = new Map(agents.map((a) => [a.member.botId, a]));
  const hitboxes = agents.map((a) => a.avatar.hitbox);
  // 1.8.0: personal space for walkers (crowd.ts) and the occasional stroll (ambient-life.ts)
  const crowd = agents.map((a) => a.body);
  const life = new AmbientLife(agents.filter((a) => !a.isLead), innerWidth < 640 ? PHONE_LIFE : DESKTOP_LIFE);
  mark('agents');
  await pause();

  // camera
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.45;
  controls.maxPolarAngle = 1.05;
  // Full 360 turn (1.3.1). The tilt stays limited so the camera never drops below the walls.
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  controls.screenSpacePanning = false;
  controls.zoomSpeed = 0.8;
  controls.rotateSpeed = 0.6;
  // Phones: one finger turns the office, two fingers pinch to zoom and drag to slide.
  // Desktop: drag turns, right-drag or Shift-drag slides (OrbitControls does Shift for us).
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  // Pinch and wheel zoom toward the fingers / mouse, not the middle of the screen.
  controls.zoomToCursor = true;
  // Keep the view over the office. OrbitControls clamps the target inside its own update,
  // so this stays smooth while damping (the old clamp in 'change' fought it and jittered).
  controls.cursor.set(0, 0, -0.5);
  controls.maxTargetRadius = MAX_TARGET_RADIUS;

  const isPhone = () => innerWidth < 640;
  /** The starting view, which the compass button goes back to. */
  const home = { target: new THREE.Vector3(), az: 0, polar: 0, dist: 0 };
  function fitCamera() {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h;
    // Phones get a taller fov so the office fills the portrait frame.
    camera.fov = isPhone() ? 34 : 30;
    camera.updateProjectionMatrix();
    // Phones look along the long side so the office runs top to bottom.
    const az = isPhone() ? 1.42 : 0.32;
    const polar = isPhone() ? 0.7 : 0.9;
    const target = new THREE.Vector3(0, 0, isPhone() ? -0.4 : -0.6);
    // a finger needs a quicker turn than a mouse: one swipe across a phone is about half a turn
    controls.rotateSpeed = isPhone() ? 1.0 : 0.6;
    // find the smallest distance that fits the floor corners (plus wall tops)
    const corners: THREE.Vector3[] = [];
    for (const x of [FLOOR.x0, FLOOR.x1]) for (const z of [FLOOR.z0, FLOOR.z1]) for (const y of [0, 3]) corners.push(new THREE.Vector3(x, y, z));
    // 1.5.0: keep the lobby and its sign in frame too
    for (const x of [LOBBY.x0, LOBBY.x1]) for (const y of [0, 2.6]) corners.push(new THREE.Vector3(x, y, LOBBY.z1));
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
    home.target.copy(target); home.az = az; home.polar = polar; home.dist = dist;
    renderer.setSize(w, h, false);
  }
  fitCamera();
  // Compile every shader up front without blocking the thread (parallel compile where the
  // GPU supports it), so the first frame is not one long task.
  try { await renderer.compileAsync(scene, camera); } catch { /* first render compiles instead */ }
  mark('compiled');
  addEventListener('resize', () => { if (intro) { fly = null; endIntro(); } fitCamera(); applyPixels(stillSharp); kick(); });

  // Any camera change, including the damped glide after letting go, keeps frames coming.
  controls.addEventListener('change', () => kick());
  controls.addEventListener('start', () => kick(400));
  controls.addEventListener('end', () => kick(700));

  // UI
  const tags = new Tags(document.getElementById('tags')!, agents);
  const card = new Card(document.getElementById('card')!, () => undefined);
  const simBtn = document.getElementById('sim-btn') as HTMLButtonElement;
  const simLabel = document.getElementById('sim-label')!;

  // ---------- filters ----------
  let filters = new Set<Filter>();
  const applyFilter = () => {
    let changed = false;
    agents.forEach((a, i) => {
      const dim = filters.size > 0 && (!isActiveBot(a.member) || !filters.has(filterOfAgent(a)));
      if (bodies.setFade(i, dim ? 0 : 1)) changed = true;
      tags.setFaded(a.member.botId, dim);
    });
    if (changed) kick();
  };

  // ---------- sound (loaded only after opt-in) ----------
  let sound: Sound | null = null;
  const syncSound = async () => {
    if (!prefs.sound) { if (sound) { sound.roomTone(false); setTimeout(() => { if (!prefs.sound) sound?.suspend(); }, 1600); } return; }
    if (!sound) {
      const { Sound: S } = await import('./sound');
      sound = new S();
    }
    if (document.hidden) { sound.suspend(); return; }
    await sound.resume();
    sound.roomTone(!reduce && !quietHours());
  };
  // Browsers only start audio after a tap or key press.
  const unlock = () => { if (prefs.sound) syncSound(); };
  addEventListener('pointerdown', unlock, { once: true });
  addEventListener('keydown', unlock, { once: true });

  /** A bot just finished: warm light at its desk, plus a chime if sound is on. */
  const celebrate = (id: string) => {
    const seat = SEATS.get(id);
    if (seat && !reduce) { glow.show(seat.pos.x, seat.pos.z, performance.now()); kick(DoneGlow.MS + 100); }
    if (sound && prefs.sound && !quietHours() && !document.hidden) sound.chime();
  };

  // ---------- camera fly-to ----------
  // Moves glide around the target on a sphere (not in a straight line), so a half turn
  // back to the start swings around the room instead of diving through it.
  type Sph = { az: number; polar: number; dist: number };
  let fly: { t0: number; ms: number; fromT: THREE.Vector3; toT: THREE.Vector3; from: Sph; to: Sph; smooth?: boolean } | null = null;
  const sphNow = (): Sph => {
    const off = camera.position.clone().sub(controls.target);
    const dist = off.length();
    return { az: Math.atan2(off.x, off.z), polar: Math.acos(Math.min(1, Math.max(-1, off.y / dist))), dist };
  };
  const placeCamera = (t: THREE.Vector3, q: Sph) => {
    controls.target.copy(t);
    camera.position.set(
      t.x + q.dist * Math.sin(q.polar) * Math.sin(q.az),
      t.y + q.dist * Math.cos(q.polar),
      t.z + q.dist * Math.sin(q.polar) * Math.cos(q.az),
    );
  };
  const glide = (toT: THREE.Vector3, to: Sph, ms = 650) => {
    const from = sphNow();
    // turn the short way round
    let d = (to.az - from.az) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    to = { ...to, az: from.az + d };
    if (reduce) { placeCamera(toT, to); controls.update(); kick(); return; }
    fly = { t0: performance.now(), ms, fromT: controls.target.clone(), toT: toT.clone(), from, to };
    kick(ms + 50);
  };
  const flyTo = (botId: string) => {
    const a = byId.get(botId);
    if (!a) return;
    const p = a.root.getWorldPosition(new THREE.Vector3());
    const now = sphNow();
    const d = Math.min(now.dist, controls.minDistance + 0.3 * (controls.maxDistance - controls.minDistance));
    if (hud.anyOpen) hud.close(false);
    card.open(a, true);
    glide(new THREE.Vector3(p.x, 0, p.z), { ...now, dist: d });
  };
  /** Back to the starting view: the compass button and the R key. */
  const resetView = () => glide(home.target, { az: home.az, polar: home.polar, dist: home.dist }, 800);
  const stepFly = (now: number) => {
    if (!fly) return false;
    const k = Math.min(1, (now - fly.t0) / fly.ms);
    // 1.8.0: the arrival uses smootherstep (zero speed and zero acceleration at both ends),
    // so the glide eases off the door and settles into the overview without a jolt.
    const e = fly.smooth ? k * k * k * (k * (6 * k - 15) + 10) : k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const f = fly.from, t2 = fly.to;
    placeCamera(new THREE.Vector3().lerpVectors(fly.fromT, fly.toT, e), { az: f.az + (t2.az - f.az) * e, polar: f.polar + (t2.polar - f.polar) * e, dist: f.dist + (t2.dist - f.dist) * e });
    if (k >= 1) { fly = null; if (intro) endIntro(); }
    return true;
  };

  // ---------- arrival (1.5.0) ----------
  // After sign-in the camera starts at the main door, looking at the glass doors and the
  // "Serrano Signal" sign, then glides up and back into the usual overview. Once per tab
  // session, never with reduce motion, and never in the fixed-perf test mode unless asked
  // (?intro=1 plays it, ?intro=hold stops on the first frame for a screenshot).
  // 1.8.0: a little longer (2.2 s to 3 s) with a gentler curve, and a longer beat at the
  // door so Yor, at the front desk just inside, is the first face you see.
  const INTRO_MS = 3000;
  const INTRO_BEAT_MS = 700;
  let intro: { minP: number; maxP: number; minD: number; maxD: number; maxR: number } | null = null;
  const introStart = () => ({ t: new THREE.Vector3((LOBBY.x0 + LOBBY.x1) / 2, 1.15, LOBBY.z1 - 1.4), q: { az: 0.1, polar: 1.25, dist: isPhone() ? 11 : 8.6 } });
  function endIntro() {
    if (!intro) return;
    controls.minPolarAngle = intro.minP; controls.maxPolarAngle = intro.maxP;
    controls.minDistance = intro.minD; controls.maxDistance = intro.maxD;
    controls.maxTargetRadius = intro.maxR;
    intro = null;
    document.documentElement.dataset.intro = '0';
    try { sessionStorage.setItem('vo-intro', '1'); } catch { /* private mode */ }
    kick(300);
  }
  function startIntro(hold: boolean) {
    intro = { minP: controls.minPolarAngle, maxP: controls.maxPolarAngle, minD: controls.minDistance, maxD: controls.maxDistance, maxR: controls.maxTargetRadius };
    controls.minPolarAngle = 0.3; controls.maxPolarAngle = 1.4;
    controls.minDistance = 1; controls.maxDistance = 400; controls.maxTargetRadius = 40;
    document.documentElement.dataset.intro = '1';
    const s0 = introStart();
    placeCamera(s0.t, s0.q);
    controls.update();
    kick(400);
    if (hold) return;
    introGo = true;
  }
  /** Called once the first frame is on screen: a short beat at the door, then the glide. */
  let introGo = false;
  function runIntro() {
    if (!introGo) return;
    introGo = false;
    setTimeout(() => {
      if (!intro) return;
      fly = { t0: performance.now(), ms: INTRO_MS, fromT: controls.target.clone(), toT: home.target.clone(), from: sphNow(), to: { az: home.az, polar: home.polar, dist: home.dist }, smooth: true };
      kick(INTRO_MS + 100);
    }, INTRO_BEAT_MS);
  }
  /** Skip straight to the overview (a tap, a key, or the compass during the arrival). */
  function skipIntro() {
    if (!intro) return;
    fly = null;
    placeCamera(home.target, { az: home.az, polar: home.polar, dist: home.dist });
    endIntro();
    controls.update();
  }
  addEventListener('keydown', () => skipIntro());
  // Any touch or click on the scene takes over from a glide in progress.
  // 3.6.0 cozy pilot: after 14s untouched the camera drifts very slowly
  // (ambient presence, reference-video DNA). Any input stops it at once;
  // reduced motion, perf-fixed runs, and an open card never drift.
  let lastInteract = performance.now();
  const stopDrift = () => { lastInteract = performance.now(); controls.autoRotate = false; };
  canvas.addEventListener('pointerdown', () => { if (intro) skipIntro(); fly = null; stopDrift(); });
  canvas.addEventListener('wheel', stopDrift, { passive: true });
  addEventListener('keydown', stopDrift);

  // Compass: points the way the camera faces, relative to the starting view. One tap resets.
  const compass = document.getElementById('compass') as HTMLButtonElement;
  const needle = compass.querySelector<SVGElement>('.needle')!;
  let compassDeg = NaN;
  const syncCompass = () => {
    const deg = Math.round(((sphNow().az - home.az) * 180) / Math.PI);
    if (deg === compassDeg) return;
    compassDeg = deg;
    needle.style.transform = `rotate(${deg}deg)`;
    const off = ((deg % 360) + 540) % 360 - 180;
    compass.classList.toggle('turned', Math.abs(off) > 3);
  };
  compass.addEventListener('click', () => resetView());
  const zoomInBtn = document.getElementById('zoom-in') as HTMLButtonElement;
  const zoomOutBtn = document.getElementById('zoom-out') as HTMLButtonElement;
  const syncZoom = () => {
    const d = camera.position.distanceTo(controls.target);
    zoomInBtn.disabled = d <= controls.minDistance + 0.01;
    zoomOutBtn.disabled = d >= controls.maxDistance - 0.01;
  };
  const zoomBy = (factor: number) => {
    if (intro) skipIntro();
    fly = null;
    const now = sphNow();
    const dist = Math.min(controls.maxDistance, Math.max(controls.minDistance, now.dist * factor));
    placeCamera(controls.target.clone(), { ...now, dist }); controls.update(); kick(300);
    syncZoom();
  };
  zoomInBtn.addEventListener('click', () => zoomBy(0.72));
  zoomOutBtn.addEventListener('click', () => zoomBy(1.38));
  controls.addEventListener('change', syncZoom);
  syncZoom();
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.key === '+' || e.key === '=') { zoomBy(0.72); e.preventDefault(); return; }
    if (e.key === '-' || e.key === '_') { zoomBy(1.38); e.preventDefault(); return; }
    if (e.key !== 'r' && e.key !== 'R') return;
    if (card.botId) return;
    resetView();
  });

  const setReduce = (on: boolean) => {
    reduce = on;
    Avatar.calm = on;
    tags.calm = on;
    document.documentElement.dataset.reduceMotion = on ? '1' : '0';
    controls.enableDamping = !on;
    kick();
    if (sound && prefs.sound) syncSound();
  };
  controls.enableDamping = !reduce;
  Avatar.calm = reduce;
  tags.calm = reduce;

  const lightNote = () => {
    const m = lighting.mode;
    return m === 'auto' ? `Auto follows Orlando time. Right now: ${lighting.phase}.` : m === 'night' ? 'After hours look, all the time.' : 'Daytime look, all the time.';
  };

  const hud = new Hud(agents, {
    fly: flyTo,
    filter: (set) => { filters = new Set(set); applyFilter(); },
    light: (mode) => { prefs.light = mode; lighting.setMode(mode, reduce); kick(reduce ? 250 : 1500); hud.lightNote(lightNote()); },
    sound: (on) => { prefs.sound = on; syncSound(); },
    motion: (on) => { prefs.reduceMotion = on; setReduce(on); },
    redraw: () => kick(400),
    onOpenPanel: () => { if (card.botId) card.close(); },
  }, { light: startMode, sound: prefs.sound, reduceMotion: reduce, demo: DEMO });
  hud.lightNote(lightNote());
  hud.initFeed(prefs.feedOpen);
  hud.onFeedToggle = (open) => { prefs.feedOpen = open; };
  hud.initFilters(prefs.filtersOpen);
  hud.onFiltersToggle = (open) => { prefs.filtersOpen = open; };
  card.escGuard = () => hud.anyOpen;
  card.onJump = (id) => flyTo(id);

  // ---------- playable Marco (3.5.0) ----------
  let followGlided = false;
  const marcoCtl = new MarcoControl({
    marco: byId.get('marco')!,
    agents,
    camera,
    canvas,
    scene,
    els: {
      prompt: document.getElementById('marco-prompt') as HTMLButtonElement,
      talk: document.getElementById('marco-talk')!,
      talkName: document.getElementById('talk-name')!,
      talkTitle: document.getElementById('talk-title')!,
      talkLine: document.getElementById('talk-line')!,
      talkChoices: document.getElementById('talk-choices')!,
      talkClose: document.getElementById('talk-close') as HTMLButtonElement,
      talkCard: document.getElementById('talk-card') as HTMLButtonElement,
      joy: document.getElementById('marco-joy')!,
      joyKnob: document.getElementById('marco-joy-knob')!,
      hint: document.getElementById('marco-hint')!,
      followBtn: document.getElementById('marco-follow') as HTMLButtonElement,
    },
    reduced: () => reduce,
    kick: (ms) => kick(ms),
    onViewCard: (id) => { marcoCtl.closeTalk(); flyTo(id); },
    onPortal: (href) => { location.href = DEMO ? (href.startsWith('/invoicing') ? '/demo-ops#invoicing' : '/demo-ops') : href; },
    inputBlocked: () => !!card.botId || hud.anyOpen || fp.active,
    followCamera: (x, z, dt, snap) => {
      controls.maxTargetRadius = 19;
      const dx = x - controls.target.x;
      const dz = z - controls.target.z;
      const dist = Math.hypot(dx, dz);
      if (!followGlided && dist > 6 && !snap) {
        // First move: one smooth glide to Marco instead of a long camera drag.
        followGlided = true;
        const now = sphNow();
        glide(new THREE.Vector3(x, 0, z), { ...now, dist: Math.min(now.dist, controls.minDistance + 0.45 * (controls.maxDistance - controls.minDistance)) }, 900);
        return;
      }
      followGlided = true;
      const k = snap ? 1 : 1 - Math.exp(-4.5 * dt);
      const mx = dx * k;
      const mz = dz * k;
      controls.target.x += mx;
      controls.target.z += mz;
      camera.position.x += mx;
      camera.position.z += mz;
    },
  });

  // ---------- first-person (Marco, Dec 28): same office/design, eye-level camera ----------
  const talkEl = document.getElementById('marco-talk')!;
  // One target function for prompt AND dialogue: nearest person Marco faces.
  const talkTarget = () => {
    const f = fp.facing; let best: typeof agents[number] | null = null, bestScore = 1e9;
    for (const a of agents) {
      if (a.member.botId === 'marco') continue;
      const dx = a.root.position.x - fp.position.x, dz = a.root.position.z - fp.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.6 || d < 0.01) continue;
      const dot = (dx / d) * f.x + (dz / d) * f.z;
      if (dot < 0.25 && d > 1.1) continue; // must be roughly in front, unless point-blank
      const score = d - dot * 0.8;
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return best;
  };
  const fp = new FirstPerson({
    camera, canvas,
    start: () => ({ x: -10.1, z: -6.2, yaw: Math.PI }), // clear pod gap spawn, no seated back in face
    colliders: () => agents.filter((a) => a.member.botId !== 'marco').map((a) => ({ x: a.root.position.x, z: a.root.position.z })),
    onInteract: () => {
      const best = talkTarget();
      if (best) { if (document.pointerLockElement) document.exitPointerLock(); if (sound && prefs.sound) sound.blip('talk'); marcoCtl.openTalk(best); }
    },
    onBump: () => { document.body.classList.add('fp-bump'); setTimeout(() => document.body.classList.remove('fp-bump'), 220); if (navigator.vibrate) navigator.vibrate(12); },
    onStep: () => { if (sound && prefs.sound) sound.blip('step'); },
    onLand: (hard) => { if (sound && prefs.sound) sound.blip('land'); if (hard && navigator.vibrate) navigator.vibrate(18); },
    onMove: (x, z) => {
      const el = document.getElementById('fp-room');
      if (!el) return;
      const zone = ZONES.find((zz) => x >= zz.rect.x0 && x <= zz.rect.x1 && z >= zz.rect.z0 && z <= zz.rect.z1);
      const label = zone?.label?.replace('\n', ' ') ?? (z < -5.5 ? 'Back aisle' : z > 2 ? 'Front aisle' : 'Open plan');
      if (el.textContent !== label) el.textContent = label;
    },
    dialogueOpen: () => !talkEl.hidden,
    reduced: () => reduce,
    kick: (ms) => kick(ms),
    nearName: () => talkTarget()?.member.name ?? null,
    onNear: (name) => {
      const el = document.getElementById('marco-prompt') as HTMLButtonElement | null;
      if (!el) return;
      if (name && fp.active) { el.innerHTML = ''; const k = document.createElement('kbd'); k.textContent = 'E'; el.append(k, document.createTextNode(' Talk to ' + name)); el.hidden = false; }
      else if (fp.active) el.hidden = true;
    },
  });
  document.getElementById('marco-prompt')?.addEventListener('click', () => { if (fp.active) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })); });
  const fpBtn = document.getElementById('fp-toggle') as HTMLButtonElement | null;
  const setFp = (on: boolean) => {
    if (on === fp.active) return;
    if (on) {
      controls.enabled = false;
      controls.autoRotate = false;
      camera.fov = isPhone() ? 68 : 62;
      camera.updateProjectionMatrix();
      byId.get('marco')!.root.visible = false;
      bodies.setFade(agents.findIndex((a) => a.member.botId === 'marco'), 0); // BodyBatch draws separately from root.visible
      tags.hovered = null; card.close();
      const promptEl = document.getElementById('marco-prompt'); if (promptEl) promptEl.hidden = true; // FP prompt is owned by onNear, never stale overview text
      const tb = document.getElementById('fp-topbar'); if (tb) tb.hidden = false;
      const mm = document.getElementById('fp-minimap'); if (mm) mm.hidden = false;
      const cp = document.getElementById('fp-compass'); if (cp) cp.hidden = false;
      world.setFirstPerson(true);
      fp.enable();
      const saved = prefs.fp;
      if (saved.x != null && saved.z != null) fp.restore(saved.x, saved.z, saved.yaw ?? Math.PI);
      const waiting = agents.filter((a) => a.eff.state === 'waiting' && !a.member.scenery);
      showObjective(waiting.length ? `Objective: ${waiting[0].member.shortName} needs your call` : 'Objective: walk the office, talk to your team');
    } else {
      const m = byId.get('marco')!;
      m.root.position.x = fp.position.x; m.root.position.z = fp.position.z;
      fp.disable();
      saveFp();
      const tb = document.getElementById('fp-topbar'); if (tb) tb.hidden = true;
      const mm = document.getElementById('fp-minimap'); if (mm) mm.hidden = true;
      const cp = document.getElementById('fp-compass'); if (cp) cp.hidden = true;
      const ob = document.getElementById('fp-objective'); if (ob) ob.hidden = true;
      world.setFirstPerson(false);
      m.root.visible = true;
      bodies.setFade(agents.findIndex((a) => a.member.botId === 'marco'), 1);
      controls.enabled = true;
      fitCamera();
    }
    fpBtn?.setAttribute('aria-pressed', String(on));
    fpBtn?.classList.toggle('on', on);
    kick(600);
  };
  fpBtn?.addEventListener('click', () => setFp(!fp.active));
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) setFp(!fp.active);
  });
  document.getElementById('fp-exit')?.addEventListener('click', () => setFp(false));
  document.getElementById('fp-recenter')?.addEventListener('click', () => fp.recenter());
  document.getElementById('fp-jump')?.addEventListener('click', (e) => { fp.jump(); const b = e.currentTarget as HTMLButtonElement; b.classList.add('pressed'); b.setAttribute('aria-pressed', 'true'); setTimeout(() => { b.classList.remove('pressed'); b.setAttribute('aria-pressed', 'false'); }, 450); });
  { const cb = document.getElementById('fp-crouch');
    cb?.addEventListener('pointerdown', (e) => { e.preventDefault(); fp.setCrouch(true); cb.setAttribute('aria-pressed', 'true'); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) cb?.addEventListener(ev, () => { fp.setCrouch(false); cb.setAttribute('aria-pressed', 'false'); }); }
  document.getElementById('fp-interact')?.addEventListener('click', () => fp && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })));
  // ---------- game shell: minimap, compass, objective, pause/settings ----------
  // DNA extracted, never copied: cozy life-sim routines, Persona daily-life
  // dialogue, BOTW affordances, Gather/Spatial proximity, lobby readability.
  const fpPrefs = prefs.fp;
  fp.sensitivity = fpPrefs.sensitivity; fp.invertY = fpPrefs.invertY;
  const discovered = new Set<string>(fpPrefs.rooms ?? []);
  const minimap = document.getElementById('fp-minimap') as HTMLCanvasElement | null;
  const compassEl = document.getElementById('fp-compass');
  const compassStrip = document.getElementById('fp-compass-strip');
  const objectiveEl = document.getElementById('fp-objective');
  let objectiveTimer: ReturnType<typeof setTimeout> | null = null;
  const showObjective = (text: string, ms = 4200) => {
    if (!objectiveEl) return;
    objectiveEl.textContent = text; objectiveEl.hidden = false;
    if (objectiveTimer) clearTimeout(objectiveTimer);
    objectiveTimer = setTimeout(() => { objectiveEl.hidden = true; }, ms);
  };
  const saveFp = () => { prefs.fp = { sensitivity: fp.sensitivity, invertY: fp.invertY, volume: fpPrefs.volume, x: fp.position.x, z: fp.position.z, yaw: fp.yawNow, rooms: [...discovered] }; };
  // Interact highlight: soft fill ring under the faced target (no outline border).
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 32),
    new THREE.MeshBasicMaterial({ color: 0xd85a38, transparent: true, opacity: 0.55, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; scene.add(ring);
  const drawMinimap = () => {
    if (!minimap || minimap.hidden) return;
    const g = minimap.getContext('2d'); if (!g) return;
    const W = minimap.width, H = minimap.height;
    // Light floorplan (Marco Dec 29: dark blocks + illegible compass fixed).
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, W, H);
    const pad = 22;
    const sx = (x: number) => pad + ((x + 18) / 36) * (W - pad * 2);
    const sz = (z: number) => pad + ((z + 12) / 22.5) * (H - pad * 2);
    const fills = ['#e8dcc8', '#dfe6d2', '#e6d5c3', '#d8e2e8', '#ead9d9'];
    ZONES.forEach((zz, i) => {
      g.fillStyle = fills[i % fills.length];
      g.fillRect(sx(zz.rect.x0), sz(zz.rect.z0), sx(zz.rect.x1) - sx(zz.rect.x0), sz(zz.rect.z1) - sz(zz.rect.z0));
      g.strokeStyle = 'rgba(20,20,22,0.35)'; g.lineWidth = 1.5;
      g.strokeRect(sx(zz.rect.x0), sz(zz.rect.z0), sx(zz.rect.x1) - sx(zz.rect.x0), sz(zz.rect.z1) - sz(zz.rect.z0));
    });
    g.fillStyle = 'rgba(20,20,22,0.78)';
    g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center';
    for (const zz of ZONES) {
      const w = sx(zz.rect.x1) - sx(zz.rect.x0);
      if (w < 44) continue;
      const label = zz.id.replace(' Office', '').replace('Corner', 'Founder');
      g.fillText(label, (sx(zz.rect.x0) + sx(zz.rect.x1)) / 2, (sz(zz.rect.z0) + sz(zz.rect.z1)) / 2 + 4, w - 4);
    }
    for (const a of agents) {
      if (a.member.botId === 'marco') continue;
      const waiting = a.eff.state === 'waiting';
      g.fillStyle = waiting ? '#d85a38' : 'rgba(20,20,22,0.5)';
      g.beginPath(); g.arc(sx(a.root.position.x), sz(a.root.position.z), waiting ? 5 : 3.5, 0, Math.PI * 2); g.fill();
      if (waiting) { g.strokeStyle = '#f7f3ea'; g.lineWidth = 2; g.stroke(); }
    }
    // Player arrow (facing), high contrast with white halo.
    const px = sx(fp.position.x), pz = sz(fp.position.z), f = fp.facing;
    const ang = Math.atan2(f.z, f.x);
    g.save(); g.translate(px, pz); g.rotate(ang);
    g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, -7); g.lineTo(-3, 0); g.lineTo(-7, 7); g.closePath();
    g.fillStyle = '#141416'; g.fill(); g.strokeStyle = '#f7f3ea'; g.lineWidth = 2.5; g.stroke();
    g.restore();
    // Compass points on the frame: N up (back offices), S down, W left, E right.
    g.fillStyle = '#141416'; g.font = '700 15px system-ui, sans-serif';
    g.fillText('N', W / 2, 16); g.fillText('S', W / 2, H - 5);
    g.fillText('W', 11, H / 2 + 5); g.fillText('E', W - 11, H / 2 + 5);
    if (compassStrip) compassStrip.style.transform = `translateX(${(-((fp.yawNow % (Math.PI * 2)) / (Math.PI * 2)) * 240).toFixed(1)}px)`;
  };
  let lastRoom = '';
  const gameTick = () => {
    if (!fp.active) { ring.visible = false; return; }
    drawMinimap();
    const target = talkTarget();
    if (target) { ring.visible = true; ring.position.x = target.root.position.x; ring.position.z = target.root.position.z; }
    else ring.visible = false;
    // NPC look-at: nearest people turn heads toward Marco (life-sim routine feel).
    for (const a of agents) {
      if (a.member.botId === 'marco' || a.walking) continue;
      const dx = fp.position.x - a.root.position.x, dz = fp.position.z - a.root.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 3.2) {
        const want = Math.atan2(dx, dz) - a.root.rotation.y;
        const wrapped = Math.atan2(Math.sin(want), Math.cos(want));
        a.avatar.head.rotation.y = Math.max(-0.7, Math.min(0.7, wrapped));
      }
    }
    const zone = ZONES.find((zz) => fp.position.x >= zz.rect.x0 && fp.position.x <= zz.rect.x1 && fp.position.z >= zz.rect.z0 && fp.position.z <= zz.rect.z1);
    const room = zone?.label?.replace('\n', ' ') ?? '';
    if (room && room !== lastRoom) {
      lastRoom = room;
      if (!discovered.has(room)) { discovered.add(room); showObjective(`Discovered ${room} · ${discovered.size} rooms found`); saveFp(); }
    }
  };
  setInterval(gameTick, 160);
  setInterval(() => chibiGlb.tick(camera.position.x, camera.position.z), 300);
  // Pause / settings (Esc or P), sensitivity + invert + volume, saved local.
  const pauseEl = document.getElementById('fp-pause') as HTMLElement | null;
  const sensEl = document.getElementById('fp-sens') as HTMLInputElement | null;
  const invertEl = document.getElementById('fp-invert') as HTMLInputElement | null;
  const volEl = document.getElementById('fp-vol') as HTMLInputElement | null;
  if (sensEl) sensEl.value = String(fp.sensitivity);
  if (invertEl) invertEl.checked = fp.invertY;
  if (volEl) volEl.value = String(fpPrefs.volume);
  const setPause = (on: boolean) => {
    if (!pauseEl) return;
    pauseEl.hidden = !on; fp.paused = on;
    if (on && document.pointerLockElement) document.exitPointerLock();
    kick(400);
  };
  addEventListener('keydown', (e) => {
    if (!fp.active) return;
    if (e.key === 'Escape' || e.key.toLowerCase() === 'p') setPause(!!pauseEl?.hidden);
  });
  document.getElementById('fp-resume')?.addEventListener('click', () => setPause(false));
  document.getElementById('fp-pause-overview')?.addEventListener('click', () => { setPause(false); setFp(false); });
  sensEl?.addEventListener('input', () => { fp.sensitivity = Number(sensEl.value); saveFp(); });
  invertEl?.addEventListener('change', () => { fp.invertY = invertEl.checked; saveFp(); });
  volEl?.addEventListener('input', () => { fpPrefs.volume = Number(volEl.value); if (sound) sound.volume = fpPrefs.volume; saveFp(); });
  // Mobile sprint toggle feeds Shift.
  document.getElementById('fp-sprint')?.addEventListener('click', (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('pressed', on);
    dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: 'Shift' }));
    if (navigator.vibrate) navigator.vibrate(8);
  });

  // Mobile joystick feeds first-person while it is on (MarcoControl input is blocked then).
  {
    const joy = document.getElementById('marco-joy')!;
    const knob = document.getElementById('marco-joy-knob')!;
    let joyId: number | null = null;
    joy.addEventListener('pointerdown', (e) => { if (fp.active) { joyId = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch { /* synthetic/ended pointer */ }; } });
    joy.addEventListener('pointermove', (e) => {
      if (!fp.active || e.pointerId !== joyId) return;
      const r = joy.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      fp.setJoystick(dx, dy);
      knob.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
      kick(200);
    });
    const joyEnd = (e: PointerEvent) => {
      if (e.pointerId !== joyId) return;
      joyId = null; fp.setJoystick(0, 0); knob.style.transform = '';
    };
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);
  }

  // Open chat means chat now (sample conversation), not a cross-office walk.
  card.onOpenChat = (id) => { const a = byId.get(id); card.close(); if (a) marcoCtl.openTalk(a); };

  // Controls hint: shows for the first 5 seconds, then hides until the i button is tapped.
  {
    const infoBtn = document.getElementById('marco-info') as HTMLButtonElement | null;
    const hintEl = document.getElementById('marco-hint');
    let manual = false;
    const applyHint = (show: boolean) => {
      if (hintEl) hintEl.hidden = !show;
      infoBtn?.setAttribute('aria-expanded', String(show));
      infoBtn?.classList.toggle('on', show);
    };
    applyHint(true);
    setTimeout(() => { if (!manual) applyHint(false); }, 5000);
    infoBtn?.addEventListener('click', () => {
      manual = true;
      applyHint(!!hintEl?.hidden);
    });
  }

  let listsTimer: ReturnType<typeof setTimeout> | 0 = 0;
  const refreshUI = () => {
    // 2.3 (spec 1.12): no summary line, no top Needs-you bubble (Marco, Dec 24); the Alerts bell count, Latest box and filter counts carry it
    hud.alerts();
    if (card.botId) card.refresh(byId.get(card.botId)!);
    applyFilter();
    // The bot list and filter counts are plain DOM. Rebuilding them on every status change
    // cost frames while the sim runs, so they catch up at most once a second.
    if (!listsTimer) listsTimer = setTimeout(() => { listsTimer = 0; hud.counts(); hud.roster(); }, 1000);
  };

  // picking
  // A tap opens a card. It counts as a tap when one finger (or the mouse) goes down and
  // up without moving much and without a second finger joining. Tags count too, and on
  // touch a tap near a bot still finds it.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const headV = new THREE.Vector3();
  const pick = (cx: number, cy: number, touch: boolean): string | null => {
    const onTag = tags.tagAt(cx, cy, touch ? 8 : 2);
    if (onTag) return onTag;
    ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // overlapping hitboxes: projected center nearest the click wins
    const hits = ray.intersectObjects(hitboxes, false);
    if (hits.length) {
      let bestId = hits[0].object.userData.botId as string, bestD = Infinity;
      for (const hit of hits) {
        headV.setFromMatrixPosition(hit.object.matrixWorld); headV.y += 0.1; headV.project(camera);
        const d = Math.hypot((headV.x * 0.5 + 0.5) * innerWidth - cx, (-headV.y * 0.5 + 0.5) * innerHeight - cy);
        if (d < bestD) { bestD = d; bestId = hit.object.userData.botId as string; }
      }
      return bestId;
    }
    if (!touch) return null;
    // nearest bot to the finger, within a finger's width
    let best: string | null = null, bestD = 34;
    for (const a of agents) {
      headV.set(0, a.avatar.tagHeight * 0.6, 0);
      a.root.localToWorld(headV);
      headV.project(camera);
      if (headV.z > 1) continue;
      const d = Math.hypot((headV.x * 0.5 + 0.5) * innerWidth - cx, (-headV.y * 0.5 + 0.5) * innerHeight - cy);
      if (d < bestD) { bestD = d; best = a.member.botId; }
    }
    return best;
  };
  const TAP_MOVE = { touch: 10, mouse: 6 };
  const TAP_MS = 500;
  const pointers = new Map<number, { x: number; y: number; t: number }>();
  let gestureMulti = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (pointers.size === 0) gestureMulti = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    if (pointers.size > 1) gestureMulti = true;
    kick(400);
  });
  const endPointer = (e: PointerEvent, cancelled: boolean) => {
    if (fp.active) { pointers.delete(e.pointerId); return; } // FP: click locks/drag-looks, never click-to-walk or body intercept
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!p || cancelled || gestureMulti) return;
    const touch = e.pointerType !== 'mouse';
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (moved > (touch ? TAP_MOVE.touch : TAP_MOVE.mouse)) return;
    if (touch && performance.now() - p.t > TAP_MS) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const id = pick(e.clientX, e.clientY, touch);
    if (id && id !== 'marco') {
      // 3.5.0: tapping a bot sends Marco over to talk; the card is one tap inside.
      if (hud.anyOpen) hud.close(false);
      card.close();
      marcoCtl.walkToBot(byId.get(id)!);
      tags.hovered = touch ? null : id;
    } else if (id === 'marco') {
      if (hud.anyOpen) hud.close(false);
      card.open(byId.get(id)!);
    } else {
      // 3.5.0: tapping the floor walks Marco there.
      ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const floorHit = new THREE.Vector3();
      if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), floorHit)) {
        card.close();
        marcoCtl.walkToPoint({ x: floorHit.x, z: floorHit.z });
      } else card.close();
    }
    kick();
  };
  canvas.addEventListener('pointerup', (e) => endPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
  canvas.addEventListener('pointermove', (e) => {
    if (fp.active) { if (tags.hovered) { tags.hovered = null; } kick(120); return; }
    // while a finger or button is down, keep drawing so the camera follows every move
    if (pointers.size) { kick(250); return; }
    if (e.pointerType !== 'mouse') return;
    const id = pick(e.clientX, e.clientY, false);
    if (id !== tags.hovered) { tags.hovered = id; kick(); }
    canvas.style.cursor = id ? 'pointer' : '';
  });
  canvas.addEventListener('wheel', () => kick(400), { passive: true });
  canvas.addEventListener('pointerleave', () => { if (tags.hovered) { tags.hovered = null; kick(); } });

  // ---------- state ----------
  let real = new Map<string, Effective>();
  let first = true;
  // 1.5.0: meetings and handoffs from the `with` field, decided once for everyone.
  const ORDER = agents.filter((a) => isActiveBot(a.member)).map((a) => a.member.botId);
  // Simulate work may walk scenery to a desk, a fake sync, or a handoff. Real pushes stay on ORDER.
  const VISUAL_ORDER = agents.filter((a) => !a.isLead).map((a) => a.member.botId);
  const sameGather = (a: Gathering | null, b: Gathering | null) => JSON.stringify(a) === JSON.stringify(b);
  /** Move bots whose meeting or visit changed because of someone else's push. */
  const syncGatherings = (states: Map<string, Effective>, skip?: string, order: readonly string[] = ORDER) => {
    const plan = planGatherings(states, order);
    for (const a of agents) {
      if (a.isLead || a.member.botId === skip) continue;
      const g = plan.get(a.member.botId) ?? null;
      if (!sameGather(a.gatherPlan, g)) a.apply(a.eff, { gather: g });
    }
    return plan;
  };
  const sim = new Simulation((id, eff, fresh) => {
    const was = byId.get(id)?.eff.state;
    const plan = planGatherings(sim.states, VISUAL_ORDER);
    byId.get(id)?.apply(eff, { fresh, gather: plan.get(id) ?? null });
    syncGatherings(sim.states, id, VISUAL_ORDER);
    if (fresh && eff.state === 'done' && was !== 'done') celebrate(id);
    refreshUI();
  });

  // Defense in depth: the Worker already validated `with`; re-check it against the roster here.
  const cleanWith = (w: With | null | undefined, id: string): With | null => {
    if (!w || typeof w !== 'object' || !Array.isArray(w.ids)) return null;
    const r = parseWith(formatWith({ mode: w.mode, ids: w.ids.map(String) }), id, ROSTER);
    return r.ok ? r.value : null;
  };
  const fromSnapshot = (s: Snapshot) => {
    const m = new Map<string, Effective>();
    for (const b of s.bots) m.set(b.botId, { state: b.state, line: b.line, updatedAt: b.updatedAt, since: b.since ?? b.updatedAt, stale: b.stale, with: cleanWith(b.with, b.botId) });
    return m;
  };
  const idle = (): Effective => ({ state: 'idle', line: '', updatedAt: null, stale: false });

  const applyReal = (instant: boolean, prev: Map<string, Effective>, serverNow: number) => {
    const plan = planGatherings(real, ORDER);
    for (const a of agents) {
      const eff = real.get(a.member.botId) ?? idle();
      const was = prev.get(a.member.botId);
      const gather = a.isLead ? null : plan.get(a.member.botId) ?? null;
      const changed = !was || was.state !== eff.state || was.updatedAt !== eff.updatedAt || was.line !== eff.line || was.stale !== eff.stale;
      if (!changed && !instant && sameGather(a.gatherPlan, gather)) continue;
      const fresh = eff.state === 'done' && validTs(eff.updatedAt) && validTs(serverNow) && serverNow - eff.updatedAt < FRESH_DONE_MS && (!was || was.updatedAt !== eff.updatedAt);
      a.apply(eff, { instant, fresh, gather });
      if (fresh && !instant && was && was.state !== 'done') celebrate(a.member.botId);
    }
    if (instant) BotAgent.respreadBreaks(agents);
    refreshUI();
  };

  let lastSnap: Snapshot | null = null;
  // Phase 1.1: unknown, error, stale or ok, plus when the state last fetched OK (office
  // clock). lastOkAt is its own fact: it never stands in for a bot's lastPush or the heartbeat.
  let fetchSt: FetchStatus = FETCH_START;
  const setFetch = (ok: boolean) => {
    const was = fetchSt.feed;
    fetchSt = onFetch(fetchSt, ok, officeNow());
    uiFlags.feed = fetchSt.feed;
    uiFlags.lastOkAt = fetchSt.lastOkAt;
    return was !== fetchSt.feed;
  };
  const showWarning = () => {
    if (DEMO) {
      const el = document.getElementById('feed-pill')!;
      el.dataset.state = 'demo';
      el.dataset.short = 'Feed';
      document.getElementById('feed-pill-text')!.textContent = 'Open sample feed';
      el.setAttribute('aria-label', 'Open activity feed. Sample data, not live.');
      el.title = 'Open activity feed';
      const fp = document.getElementById('founding-pill') as HTMLAnchorElement | null;
      if (fp) {
        fp.textContent = '3 founding · $400 · Sample';
        fp.setAttribute('aria-label', '3 founding spots open, $400 Discovery, sample');
        fp.href = '/demo-ops#today';
      }
      const brand = document.querySelector<HTMLAnchorElement>('.hd-brand');
      if (brand) brand.href = '/demo/';
      const bell = document.querySelector<HTMLAnchorElement>('.hd-bell');
      if (bell) { bell.href = '/demo-ops#inbox'; bell.setAttribute('aria-label', 'Sample alerts'); }
      hud.feed([], null);
      return;
    }
    hud.pill(lastSnap, fetchSt);
    const fp=document.getElementById('founding-pill'); if(fp && lastSnap?.founding){ fp.textContent=lastSnap.founding.label; fp.hidden=lastSnap.founding.open<=0; }
  };
  const nameOf = (id: string) => byId.get(id)?.member.shortName ?? 'A bot';

  let pollFailures = 0;
  let pollTimer = 0;
  const pollLeader = new PollLeader('office', (() => { try { return sessionStorage.getItem('vo-office-tab-id') ?? undefined; } catch { return undefined; } })());
  pollLeader.startHeartbeat();
  const circuitStore = () => { try { return localStorage; } catch { return null; } };
  let quotaUntil: number | null = readQuotaCircuit(circuitStore(), Date.now());
  const schedulePoll = (override?: number) => {
    if (DEMO) return;
    clearTimeout(pollTimer);
    const delay = override ?? (quotaUntil && quotaUntil > Date.now()
      ? Math.max(1_000, quotaUntil - Date.now() + Math.round(Math.random() * 5_000))
      : pollFailures ? nextDelay(pollFailures, Math.random()) : POLL_MS);
    pollTimer = window.setTimeout(() => void poll(), delay);
  };
  const poll = async () => {
    if (document.hidden) { schedulePoll(); return; } // a hidden tab does no work; we catch up when it is shown
    if (quotaUntil && quotaUntil > Date.now()) { if (setFetch(false)) refreshUI(); showWarning(); schedulePoll(); return; }
    if (!DEMO && !pollLeader.isLeader()) { schedulePoll(15_000); return; } // follower tab: no network
    try {
      // Phase 1: Marco is not a bot, so no stored row for him reaches any count, list or badge.
      const s = withoutLeads(DEMO ? (await import('./demo-data')).demoSnapshot() : await takeFirstState(), NON_OPERATIONAL_IDS);
      // Phase 1: ages count from the server's clock, so a fast or slow laptop shows the same ages.
      setServerClock(s.now);
      pollFailures = 0;
      quotaUntil = null;
      clearQuotaCircuit(circuitStore());
      setFetch(true);
      lastSnap = s;
      const prev = real;
      real = fromSnapshot(s);
      const td = s.today;
      world.usageBoard.draw(
        s.usage ? { percentLeft: s.usage.percentLeft, resetsAt: s.usage.resetsAt, readAt: s.usage.readAt } : null,
        td ? { done: td.done.map(nameOf), waiting: td.waiting.map(nameOf), error: td.error.map(nameOf) } : null,
      );
      hud.feed(s.history ?? [], s.historySince ?? null);
      if (!sim.running) applyReal(first, prev, s.now);
      first = false;
      if (!DEMO) { try { new BroadcastChannel('virtual-office-office').postMessage({ snapshot: s }); } catch { /* older browser */ } }
    } catch (e) {
      if (e instanceof AuthError) { location.href = '/login'; return; }
      if (e instanceof QuotaError) {
        quotaUntil = e.retryAt && e.retryAt > Date.now() ? e.retryAt : quotaRetryAt(Date.now());
        openQuotaCircuit(circuitStore(), quotaUntil);
      } else pollFailures += 1;
      // Phase 1: a failed first poll is a connection problem, not a quiet office. Every label
      // says the feed hasn't loaded, never "Idle". Phase 1.1: no bot is sent anywhere either,
      // and `first` stays true so the first good poll places everyone at once, with no walk.
      // A later failure keeps the last known state on screen and the pill says so, with its time.
      if (setFetch(false)) refreshUI();
    }
    showWarning();
    schedulePoll();
  };
  if (!DEMO) {
    try {
      new BroadcastChannel('virtual-office-office').onmessage = (e: MessageEvent) => {
        const s = (e.data as { snapshot?: Snapshot } | null)?.snapshot;
        if (!s || pollLeader.isLeader()) return;
        const snap = withoutLeads(s, NON_OPERATIONAL_IDS);
        setServerClock(snap.now);
        setFetch(true);
        lastSnap = snap;
        const prev = real;
        real = fromSnapshot(snap);
        const td = snap.today;
        world.usageBoard.draw(
          snap.usage ? { percentLeft: snap.usage.percentLeft, resetsAt: snap.usage.resetsAt, readAt: snap.usage.readAt } : null,
          td ? { done: td.done.map(nameOf), waiting: td.waiting.map(nameOf), error: td.error.map(nameOf) } : null,
        );
        hud.feed(snap.history ?? [], snap.historySince ?? null);
        if (!sim.running) applyReal(first, prev, snap.now);
        first = false;
        showWarning();
      };
    } catch { /* older browser */ }
  }
  mark('ui');
  await poll();
  mark('poll');
  // Mark working bots as stale locally between polls too.
  setInterval(() => {
    if (sim.running || document.hidden) return;
    const now = officeNow();
    for (const [id, e] of real) {
      if (e.state === 'working' && !e.stale && validTs(e.updatedAt) && now - e.updatedAt > STALE_WORKING_MS) {
        e.stale = true;
        byId.get(id)?.apply({ ...e });
      }
    }
    syncGatherings(real); // a stale bot leaves its meeting or visit
    refreshUI();
    showWarning();
    if (sound && prefs.sound) sound.roomTone(!reduce && !quietHours());
  }, 30000);

  // ---------- simulation ----------
  const startSim = () => {
    const cur = new Map<string, Effective>();
    agents.forEach((a) => cur.set(a.member.botId, { ...a.eff }));
    sim.start(cur);
    simLabel.hidden = false;
    simLabel.textContent = 'Preview only · Fake activity';
    simLabel.title = 'Local browser preview only. Real bot statuses are untouched.';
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

  // Test hook for the screenshot script (only with ?perf=fixed). Read-only except focus(), which only moves the camera.
  if (PERF_FIXED) {
    const box3 = new THREE.Box3();
    const v = new THREE.Vector3();
    (window as unknown as { __office: unknown }).__office = {
      ready: () => shown,
      glbStats: () => chibiGlb.stats(),
      botRects: () => agents.map((a) => {
        box3.setFromObject(a.root);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < 8; i++) {
          v.set(i & 1 ? box3.max.x : box3.min.x, i & 2 ? box3.max.y : box3.min.y, i & 4 ? box3.max.z : box3.min.z).project(camera);
          const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
          x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
        }
        return { botId: a.member.botId, name: a.member.shortName, state: a.eff.state, walking: a.walking, area: a.breakArea, scenery: !!a.member.scenery, x0, y0, x1, y1 };
      }),
      /** Static furniture sitting on a lettering band (should be empty). */
      bandViolations: () => world.bandViolations.slice(),
      /** Bots standing or sitting on a lettering band (should be empty). */
      botsOnBands: () => {
        const out: string[] = [];
        for (const a of agents) {
          if (a.walking) continue;
          const p = a.root.position;
          for (const zz of ZONES) {
            if (!zz.label) continue;
            const r = zz.rect, z0 = r.z1 - zz.band;
            if (p.x > r.x0 + 0.25 && p.x < r.x1 - 0.25 && p.z + 0.22 > z0 && p.z < r.z1) out.push(`${a.member.shortName} on ${zz.id}`);
          }
        }
        return out;
      },
      /** Pairs of visible name tags whose boxes overlap on screen (should be empty). */
      tagOverlaps: () => {
        const els = [...document.querySelectorAll<HTMLElement>('#tags .tag:not(.hidden)')];
        const rs = els.map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight);
        const out: { a: string; b: string; area: number }[] = [];
        for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
          const a = rs[i].r, b = rs[j].r;
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 0.5 && h > 0.5) out.push({ a: rs[i].el.textContent ?? '', b: rs[j].el.textContent ?? '', area: Math.round(w * h) });
        }
        return out;
      },
      visibleTags: () => document.querySelectorAll('#tags .tag:not(.hidden)').length,
      /** Screen point of a bot's visible tag center, or its body when the tag is hidden. */
      tapPoint: (botId: string) => {
        const a = byId.get(botId);
        if (!a) return null;
        headV.set(0, a.avatar.tagHeight * 0.55, 0);
        a.root.localToWorld(headV);
        headV.project(camera);
        return { x: (headV.x * 0.5 + 0.5) * innerWidth, y: (-headV.y * 0.5 + 0.5) * innerHeight };
      },
      cardFor: () => card.botId,
      /** 3.5.0: playable Marco state and drivers for QA. */
      marco: () => marcoCtl.state(),
      marcoWalk: (x: number, z: number) => marcoCtl.walkToPoint({ x, z }),
      marcoVisit: (botId: string) => { const a = byId.get(botId); return a ? marcoCtl.walkToBot(a) : false; },
      marcoTalk: () => marcoCtl.interact(),
      /** Test-only placement for proximity-prompt QA. */
      marcoPlace: (x: number, z: number) => { const m = byId.get('marco')!; m.root.position.set(x, 0, z); marcoCtl.step(0.016); kick(300); },
      marcoOpenTalk: (botId: string) => { const a = byId.get(botId); if (a) marcoCtl.openTalk(a); return !!a; },
      /** Open a bot's card the same way search and the Team tab do (fly there, then open). */
      openCard: (botId: string) => { if (byId.has(botId)) flyTo(botId); },
      /** 1.8.0: every bot's floor position and whether it walks, for the personal-space checks. */
      floor: () => agents.map((a) => ({ name: a.member.shortName, x: a.root.position.x, z: a.root.position.z, walking: a.walking, area: a.breakArea, atDesk: a.atDesk, scenery: !!a.member.scenery })),
      /** 1.8.0: test-only, make every ambient stroll happen now (one call = one stroll attempt). */
      strollNow: () => { for (const a of agents) if (!a.isLead && a.stroll(() => 0)) return a.member.shortName; return null; },
      /** World position of a bot, for close-up screenshots. */
      botPos: (botId: string) => { const a = byId.get(botId); return a ? { x: a.root.position.x, z: a.root.position.z } : null; },
      /** Draw calls in the last rendered frame (three's own counter). */
      drawCalls: () => renderer.info.render.calls,
      /** Screen boxes of the TV pictures, which change once a second on purpose. */
      tvRects: () => TVS.map((tv) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        const c = Math.cos(tv.facing), sn = Math.sin(tv.facing);
        for (const [lx, ly] of [[-0.46, 0.5], [0.46, 0.5], [-0.46, 1.06], [0.46, 1.06]]) {
          // same rotation as world.put (about y), screen plane sits at local z 0
          headV.set(tv.x + lx * c, ly, tv.z - lx * sn).project(camera);
          const sx = (headV.x * 0.5 + 0.5) * innerWidth, sy = (-headV.y * 0.5 + 0.5) * innerHeight;
          x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
        }
        return { x0: x0 - 2, y0: y0 - 2, x1: x1 + 2, y1: y1 + 2 };
      }),
      view: () => ({ tx: +controls.target.x.toFixed(3), tz: +controls.target.z.toFixed(3), dist: +camera.position.distanceTo(controls.target).toFixed(3), min: +controls.minDistance.toFixed(3), max: +controls.maxDistance.toFixed(3) }),
      /** Test-only: turn to the starting view plus deg degrees (instant), keeping the zoom. */
      orbit: (deg: number) => {
        fly = null;
        placeCamera(home.target, { az: home.az + (deg * Math.PI) / 180, polar: home.polar, dist: home.dist });
        controls.update();
        world.cutaway(camera.position, performance.now(), true);
        kick(600);
      },
      /** Camera turn from the starting view, in degrees (0..359), and which walls are down. */
      heading: () => ({ deg: ((Math.round(((sphNow().az - home.az) * 180) / Math.PI) % 360) + 360) % 360, cut: world.cutState() }),
      /** Arrival state: null when the overview is up, or where the camera is in the glide. */
      intro: () => (intro ? { gliding: !!fly } : null),
      skipIntro: () => skipIntro(),
      /** Test-only: start Simulate work and stage a meeting (fake motion, labelled as simulation). */
      simMeet: (managerKey?: string) => { if (!sim.running) startSim(); sim.meet(managerKey); },
      /** Test-only: start Simulate work and stage a handoff from botId to its manager. */
      simHandoff: (botKey?: string) => { if (!sim.running) startSim(); sim.handoff(botKey); },
      /** Where each bot is gathered right now (meeting or handoff), for the screenshot checks. */
      gathering: () => agents.filter((a) => a.gatherPlan).map((a) => ({ botId: a.member.botId, ...a.gatherPlan!, atDesk: a.atDesk, walking: a.walking, x: +a.root.position.x.toFixed(2), z: +a.root.position.z.toFixed(2) })),
      /** The C-suite offices, for the close-up screenshots. */
      offices: () => OFFICES.map((o) => ({ id: o.id, cx: o.cx })),
      renderMs: () => { const gl = renderer.getContext(); gl.finish(); const t = performance.now(); renderer.render(scene, camera); gl.finish(); return Math.round(performance.now() - t); },
      /** Test-only close-up: look at (x, y, z) from dist away, tilted polar, turned deg from the start. Lifts the zoom limit until fitView(). */
      closeUp: (x: number, y: number, z: number, dist: number, polar: number, deg = 0) => {
        fly = null;
        controls.minDistance = Math.min(controls.minDistance, dist);
        controls.maxPolarAngle = Math.max(controls.maxPolarAngle, polar);
        controls.maxTargetRadius = Math.max(controls.maxTargetRadius, Math.hypot(x, z) + 1);
        placeCamera(new THREE.Vector3(x, y, z), { az: home.az + (deg * Math.PI) / 180, polar, dist });
        controls.update();
        world.cutaway(camera.position, performance.now(), true);
        kick(600);
      },
      /** Back to the normal limits and the starting view. */
      fitView: () => { fly = null; controls.maxPolarAngle = 1.05; controls.maxTargetRadius = MAX_TARGET_RADIUS; fitCamera(); world.cutaway(camera.position, performance.now(), true); kick(600); },
      /** Test-only camera move for close-up screenshots: look at (x, z), zoomed by frac (0 = closest). */
      focus: (x: number, z: number, frac: number) => {
        const dir = camera.position.clone().sub(controls.target).normalize();
        controls.target.set(x, 0, z);
        const d = controls.minDistance + frac * (controls.maxDistance - controls.minDistance);
        camera.position.copy(controls.target).addScaledVector(dir, d);
        controls.update();
        kick(600);
      },
    };
  }

  // ---------- loop ----------
  // Render on demand. While something moves (camera, people walking, a hover) we draw on
  // animation frames. Otherwise a slow timer redraws only what changes on its own (the
  // research screens, rack lights, the clock). Hidden or offscreen means no drawing at all.
  const monitor = new FrameMonitor(tier, (next, scale) => {
    tier = next;
    set = TIERS[next];
    Avatar.ambientOn = set.ambientLoops;
    dprScale = scale;
    applyPixels(stillSharp);
    document.documentElement.dataset.tier = tier;
  });

  const paused = () => document.hidden || !onScreen;

  const updateScreens = () => {
    let changed = false;
    for (const a of agents) {
      const s = a.eff.state;
      // Only a bot actually sitting at its own desk lights its laptop (not at a meeting or visit).
      const onDesk = a.atDesk && (s === 'working' || s === 'waiting' || s === 'blocked' || s === 'error');
      // 1.8.0: a scenery bot sitting at its desk as decor gets the dim screen, never the bright "working" one
      const want = onDesk ? (s === 'working' && !a.eff.stale ? 0.55 : 0.28) : a.isLead ? 0.3 : !a.walking && a.sceneryAtDesk ? 0.28 : 0.0;
      if (world.setScreen(a.isLead ? 'marco' : a.member.botId, want, s === 'error')) changed = true;
    }
    return changed;
  };

  const heads: THREE.Vector3[] = TEAM.map(() => new THREE.Vector3());
  const waitingHeads: THREE.Vector3[] = [];
  const syncMarkers = () => {
    waitingHeads.length = 0;
    agents.forEach((a, i) => {
      // Scenery waiting is a pose. The "needs Marco" marker stays on active bots.
      if (!isActiveBot(a.member) || a.eff.state !== 'waiting' || a.walking) return;
      const v = heads[i].set(0, a.avatar.tagHeight - 0.4, 0);
      a.root.localToWorld(v);
      waitingHeads.push(v);
    });
    camera.updateMatrixWorld();
    markers.sync(waitingHeads, camera);
  };

  const finishBoot = () => {
    if (window.__voBoot) { window.__voBoot.finish(reduce, runIntro); return; }
    loading.classList.add('done');
    loading.setAttribute('aria-hidden', 'true');
    loading.removeAttribute('aria-busy');
    document.body.classList.remove('is-booting');
    runIntro();
  };
  const draw = () => {
    updateScreens();
    syncMarkers();
    scene.updateMatrixWorld();
    bodies.sync();
    if (!shown) mark('preRender');
    renderer.render(scene, camera);
    if (!shown) mark('render');
    syncCompass();
    tags.update(camera, innerWidth, innerHeight, card.botId);
    if (!shown) {
      shown = true; mark('firstDraw');
      finishBoot();
    }
  };

  /** Advance the clock. Large gaps (after a pause) are clamped so nobody teleports. */
  const step = (now: number, maxDt: number) => {
    const dt = Math.min((now - lastTick) / 1000, maxDt);
    lastTick = now;
    t += dt;
    Avatar.advance(dt);
    // personal space: only computed while someone walks (a still office costs nothing),
    // in fixed slices so a slow frame never lets two walkers step through each other
    return BotAgent.stepAll(agents, crowd, dt);
  };

  const frame = (now: number) => {
    raf = 0;
    if (paused()) return;
    // Motion gets the small buffer before this frame is drawn, so a walk never renders at still-size.
    if (stillSharp) applyPixels(false);
    const flying = fp.active ? false : stepFly(now);
    const moving = fp.active ? false : controls.update();
    const dtFrame = Math.min((now - lastTick) / 1000, 0.5);
    const fpActive = fp.step(Math.max(0, dtFrame));
    const marcoActive = fp.active ? false : marcoCtl.step(Math.max(0, dtFrame));
    const walking = step(now, 0.5);
    const glowing = glow.update(now);
    let lit = false;
    if (lighting.blending) { lit = lighting.tick(Date.now(), now - lastLight); }
    lastLight = now;
    const cutting = world.cutaway(camera.position, now, reduce);
    const busy = flying || moving || walking || marcoActive || fpActive || glowing || lit || cutting || now < busyUntil;
    // keep the frame cap on low-end devices
    const minGap = 1000 / set.fpsCap - 2;
    if (now - lastDraw >= minGap) {
      if (prevBusy && !PERF_FIXED) monitor.sample(now - lastDraw);
      world.ambient(t);
      draw();
      lastDraw = now;
    }
    prevBusy = busy;
    // Only one loop at a time. Something inside this frame (an OrbitControls 'change' while
    // damping or clamping the target) may already have called kick() and booked the next
    // frame; booking a second one doubled the loops every frame (found in 1.5.0 testing).
    if (busy) { if (!raf) raf = requestAnimationFrame(frame); }
    else scheduleAmbient();
  };

  /** 1.8.0: strolls only when nothing else is going on and motion is welcome. */
  const AMBIENT_TEST = params.get('ambient') === '1';
  const lifeAllowed = () => (!PERF_FIXED || AMBIENT_TEST) && !reduce && !sim.running && !intro && !!lastSnap && !paused(); // ambient walking is office life, not Simulate work; phone timing caps walkers
  const ambientTick = () => {
    timer = 0;
    if (paused()) return;
    const now = performance.now();
    life.tick(now, lifeAllowed());
    const marcoActive = fp.active ? false : marcoCtl.step(Math.min((now - lastTick) / 1000, 0.5));
    const walking = step(now, 0.5);
    if (marcoActive) { kick(); return; }
    if (walking || now < busyUntil) { kick(); return; }
    if (!reduce && !PERF_FIXED && !card.botId && now - lastInteract > 14000) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.22; // one slow orbit in about four and a half minutes
      kick(400);
      return;
    }
    // Nothing is moving: spend the idle tick on a sharper picture. The next walk drops it again.
    if (!stillSharp) applyPixels(true);
    // Time-of-day check rides on this slow tick, never on its own timer.
    lighting.tick(Date.now(), now - lastLight);
    lastLight = now;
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
    if (sound && prefs.sound) syncSound();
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
  {
    const q = params.get('intro');
    let seen = false;
    try { seen = sessionStorage.getItem('vo-intro') === '1'; } catch { /* private mode */ }
    const want = PERF_FIXED ? q === '1' || q === 'hold' : q !== '0' && !seen;
    if (want && !reduce) startIntro(q === 'hold');
  }
  // first frames: enough to measure the device before settling down
  kick(PERF_FIXED ? 300 : 1200);
}

boot().catch((e) => {
  console.error(e);
  const kind = classifyBootError(e);
  reportBootError(kind, e);
  window.__voBoot?.fail(bootErrorMessage(kind), true);
});
