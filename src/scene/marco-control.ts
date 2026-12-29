// 3.5.0: Marco as a playable character. WASD / arrows (camera-relative), click or tap
// the floor to walk there, tap a bot to walk over, E (or the prompt) to talk, and a
// touch joystick on coarse pointers. Movement is velocity-smoothed with axis-separated
// collision sliding and soft separation from bots, so it reads human, never janky.
// Bots keep their real statuses; conversation lines come from the bot's live state.

import * as THREE from 'three';
import type { BotAgent } from './agents';
import { MARCO_SEAT, MARCO_SIT_SPOTS, BOOK_SPOTS, PORTALS, openFloorAt, type P, type Seat, type SitSpot, type BookSpot } from './layout';
import { PERSONAS } from './personas';
import { findPath, walkable, nearestWalkable } from './nav';

const WALK = 2.35; // 3.5.1: a little faster, this is a big office
const BRISK = 3.5; // Shift
const TALK_R = 2.05;
const TALK_KEEP_R = 2.45; // hysteresis so the prompt does not flicker as a bot strolls
const BODY_GAP = 0.52;

export interface MarcoEls {
  prompt: HTMLButtonElement;
  talk: HTMLElement;
  talkName: HTMLElement;
  talkTitle: HTMLElement;
  talkLine: HTMLElement;
  talkChoices: HTMLElement;
  talkClose: HTMLButtonElement;
  talkCard: HTMLButtonElement;
  joy: HTMLElement;
  joyKnob: HTMLElement;
  hint: HTMLElement;
  followBtn: HTMLButtonElement;
}

export interface MarcoOpts {
  marco: BotAgent;
  agents: BotAgent[];
  camera: THREE.Camera;
  canvas: HTMLCanvasElement;
  scene: THREE.Object3D;
  els: MarcoEls;
  reduced: () => boolean;
  kick: (ms?: number) => void;
  onViewCard: (botId: string) => void;
  /** True while a card/panel/search owns the keyboard; movement keys stand down. */
  inputBlocked: () => boolean;
  /** Move the orbit target (and camera with it) toward Marco; snap under reduce motion. */
  followCamera: (x: number, z: number, dt: number, snap: boolean) => void;
  /** Enter a portal room: open that page. */
  onPortal: (href: string, label: string) => void;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const angleLerp = (a: number, b: number, maxStep: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + clamp(d, -maxStep, maxStep);
};

export class MarcoControl {
  private o: MarcoOpts;
  private vel = { x: 0, z: 0 };
  private keys = new Set<string>();
  private joyVec = { x: 0, z: 0 };
  private path: P[] = [];
  private pathBot: BotAgent | null = null;
  private pathBotSince = 0;
  private seated = true;
  private pose: 'sit' | 'stand' | 'walk' = 'sit';
  private near: BotAgent | null = null;
  private nearDesk = false;
  private nearSit: SitSpot | null = null;
  private nearBook: BookSpot | null = null;
  private seatedSeat: Seat = MARCO_SEAT;
  private carryingBook = false;
  private bookMesh: THREE.Mesh;
  private jumpY = 0;
  private jumpV = 0;
  private portalFired = '';
  talking: BotAgent | null = null;
  follow = true;
  private marker: THREE.Mesh;
  private markerT = 0;

  constructor(opts: MarcoOpts) {
    this.o = opts;
    opts.marco.playerControlled = true;
    // Destination ring: a flat terracotta circle that settles where Marco is headed.
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.22, 40),
      new THREE.MeshBasicMaterial({ color: '#d85a38', transparent: true, opacity: 0, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.02;
    opts.scene.add(this.marker);
    // The book Marco can pick up in the Library or his office.
    this.bookMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.15), new THREE.MeshLambertMaterial({ color: '#d85a38' }));
    this.bookMesh.position.set(0, -0.36, 0.1);
    this.bookMesh.rotation.x = -0.5;
    this.bookMesh.visible = false;
    opts.marco.avatar.armL.add(this.bookMesh);
    this.bindInput();
    this.syncPrompt();
  }

  get pos(): P {
    const p = this.o.marco.root.position;
    return { x: p.x, z: p.z };
  }
  get speed(): number { return Math.hypot(this.vel.x, this.vel.z); }
  get moving(): boolean { return this.speed > 0.12 || this.path.length > 0; }
  state() {
    return {
      x: +this.pos.x.toFixed(2), z: +this.pos.z.toFixed(2), speed: +this.speed.toFixed(2),
      seated: this.seated, path: this.path.length,
      near: this.near?.member.shortName ?? null,
      talking: this.talking?.member.shortName ?? null, follow: this.follow, jumpY: +this.jumpY.toFixed(2), book: this.carryingBook,
    };
  }

  // ---------- public actions ----------

  /** Walk to a floor point (click/tap). Returns false when unreachable. */
  walkToPoint(p: P): boolean {
    const path = findPath(this.pos, p);
    if (!path || path.length < 2) return false;
    this.path = path.slice(1);
    this.pathBot = null; this.pathBotSince = 0;
    this.showMarker(path[path.length - 1]);
    this.stand();
    this.o.kick(600);
    return true;
  }

  /** Walk over to a bot and open the conversation on arrival (tap a bot). */
  walkToBot(bot: BotAgent): boolean {
    const bp = bot.root.position;
    if (Math.hypot(this.pos.x - bp.x, this.pos.z - bp.z) < TALK_R) { this.openTalk(bot); return true; }
    // Stand a comfortable step away, on the side Marco is coming from.
    const dx = this.pos.x - bp.x;
    const dz = this.pos.z - bp.z;
    const d = Math.hypot(dx, dz) || 1;
    const want = { x: bp.x + (dx / d) * 0.95, z: bp.z + (dz / d) * 0.95 };
    const spot = nearestWalkable(want.x, want.z, 2.4) ?? nearestWalkable(bp.x, bp.z, 2.4);
    if (!spot) { this.openTalk(bot); return true; }
    if (Math.hypot(this.pos.x - spot.x, this.pos.z - spot.z) < 0.25) {
      this.openTalk(bot);
      return true;
    }
    const path = findPath(this.pos, spot);
    if (!path || path.length < 2) { this.openTalk(bot); return true; }
    this.path = path.slice(1);
    this.pathBot = bot;
    this.pathBotSince = performance.now();
    this.showMarker(spot);
    this.stand();
    this.o.kick(600);
    return true;
  }

  /** E key / prompt tap: talk to the nearest bot, or sit at Marco's desk. */
  interact(): void {
    if (this.talking) { this.closeTalk(); return; }
    this.updateNear();
    // A nearby bot wins over Stand up: E near Iggy always talks to Iggy.
    if (this.near) { this.openTalk(this.near); return; }
    if (this.seated) { this.stand(); return; }
    if (this.nearBook) { this.toggleBook(); return; }
    if (this.nearSit) { this.sitAt(this.nearSit.seat); return; }
    if (this.nearDesk) this.sit();
  }
  private toggleBook(): void {
    this.carryingBook = !this.carryingBook;
    this.bookMesh.visible = this.carryingBook;
    this.o.kick(400);
  }
  jump(): void {
    if (this.jumpY > 0 || this.talking) return;
    // Space always does something visible: from a chair it stands Marco up first,
    // then hops. A taller arc reads clearly at the default whole-office zoom.
    if (this.seated) this.stand();
    this.jumpV = this.o.reduced() ? 2.6 : 4.1;
    this.o.kick(650);
  }

  openTalk(bot: BotAgent): void {
    if (this.talking === bot) return;
    this.closeTalk();
    this.path = [];
    this.pathBot = null; this.pathBotSince = 0;
    this.pathBotSince = 0;
    this.vel.x = 0; this.vel.z = 0;
    this.stand();
    this.talking = bot;
    const bp = bot.root.position;
    const mp = this.pos;
    bot.reactToMarco(Math.atan2(mp.x - bp.x, mp.z - bp.z));
    this.faceToward(bp.x, bp.z);
    const m = bot.member;
    this.o.els.talkName.textContent = m.shortName;
    this.o.els.talkTitle.textContent = `${m.scenery ? `${m.title} · background character` : m.title}${document.documentElement.dataset.demo === '1' ? ' · sample conversation' : ''}`;
    this.say(this.greeting(bot));
    this.renderChoices(bot);
    this.o.els.talk.hidden = false;
    this.syncPrompt();
    this.o.kick(600);
  }

  closeTalk(): void {
    if (!this.talking) return;
    this.talking.endReact();
    this.talking = null;
    this.o.els.talk.hidden = true;
    this.syncPrompt();
    this.o.kick(300);
  }

  toggleFollow(): void {
    this.follow = !this.follow;
    this.o.els.followBtn.setAttribute('aria-pressed', String(this.follow));
    this.o.els.followBtn.classList.toggle('on', this.follow);
    if (this.follow) this.o.followCamera(this.pos.x, this.pos.z, 0, this.o.reduced());
    this.o.kick(400);
  }

  // ---------- conversation copy (real status only) ----------

  private greeting(bot: BotAgent): string {
    const persona = PERSONAS[bot.member.key];
    if (persona && bot.member.key !== 'iggy') return `${persona.greet} ${persona.iggy}`;
    if (persona) return persona.greet;
    const e = bot.eff;
    const name = bot.member.shortName;
    if (bot.member.scenery) return `Hey Marco. I'm ${name}, part of the room here. ${bot.member.about}`;
    switch (e.state) {
      case 'working': return e.line ? `Hey Marco. I'm on it: ${e.line}` : `Hey Marco. Heads down, working.`;
      case 'waiting': return e.line ? `Marco, good timing. I need you: ${e.line}` : `Marco, good timing. I'm waiting on your call.`;
      case 'blocked': return e.line ? `Hey Marco. I'm blocked: ${e.line}` : `Hey Marco. I'm stuck on a teammate, not on you.`;
      case 'error': return e.line ? `Marco. Something broke: ${e.line}` : `Marco. I hit an error and stopped.`;
      case 'done': return e.line ? `Hey Marco. Done: ${e.line}` : `Hey Marco. Just wrapped up.`;
      default: return `Hey Marco. Between tasks right now. ${bot.member.role}`;
    }
  }

  private sayTimer: ReturnType<typeof setInterval> | null = null;
  /** Persona-style typewriter; click/choice skips, reduced motion is instant. */
  private say(line: string): void {
    if (this.sayTimer) { clearInterval(this.sayTimer); this.sayTimer = null; }
    const el = this.o.els.talkLine;
    if (this.o.reduced() || line.length < 24) { el.textContent = line; return; }
    let i = 0; el.textContent = '';
    this.sayTimer = setInterval(() => {
      i = Math.min(line.length, i + 3);
      el.textContent = line.slice(0, i);
      if (i >= line.length && this.sayTimer) { clearInterval(this.sayTimer); this.sayTimer = null; }
    }, 16);
    el.onclick = () => { if (this.sayTimer) { clearInterval(this.sayTimer); this.sayTimer = null; el.textContent = line; } };
  }

  private renderChoices(bot: BotAgent): void {
    const box = this.o.els.talkChoices;
    box.replaceChildren();
    const persona = PERSONAS[bot.member.key];
    const add = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'talk-choice';
      b.textContent = label;
      b.addEventListener('click', () => { fn(); this.o.kick(300); });
      box.append(b);
    };
    if (persona) {
      for (const topic of persona.topics) {
        let step = 0;
        add(topic.label, () => {
          this.say(topic.lines[Math.min(step, topic.lines.length - 1)]);
          step++;
          if (step >= topic.lines.length) step = 0;
        });
      }
      add('What do you need from me?', () => this.say(
        bot.eff.state === 'waiting' ? (bot.eff.line || 'A decision from you, then I can move.')
        : bot.eff.state === 'error' ? 'A look at the error when you have a minute.'
        : 'Nothing right now. Iggy has the queue; you make the calls.'));
      add('See you', () => { this.say(persona.farewell); setTimeout(() => this.closeTalk(), 650); });
      return;
    }
    add('What are you working on?', () => this.say(bot.eff.line || bot.member.role));
    add('Keep it up', () => this.say('Thanks, Marco. Back to it.'));
  }

  // ---------- input ----------

  private bindInput(): void {
    const moveKeys = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest?.('input, textarea, select, [contenteditable]')) return;
      const k = e.key.toLowerCase();
      if (k === 'shift') { this.keys.add('shift'); return; }
      if (k === 'e' && !this.o.inputBlocked()) { this.interact(); return; }
      if ((k === ' ' || k === 'spacebar') && !this.o.inputBlocked()) { this.jump(); e.preventDefault(); return; }
      if (k === 'escape' && this.talking) { this.closeTalk(); return; }
      if (!moveKeys.includes(k) || this.o.inputBlocked()) return;
      this.keys.add(k);
      this.path = [];
      this.pathBot = null; this.pathBotSince = 0;
      this.closeTalk();
      this.stand();
      e.preventDefault();
      this.o.kick(400);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.joyVec = { x: 0, z: 0 }; });

    this.o.els.prompt.addEventListener('click', () => this.interact());
    this.o.els.talkClose.addEventListener('click', () => this.closeTalk());
    this.o.els.talkCard.addEventListener('click', () => {
      if (this.talking) this.o.onViewCard(this.talking.member.botId);
    });
    this.o.els.followBtn.addEventListener('click', () => this.toggleFollow());
    this.o.els.followBtn.setAttribute('aria-pressed', 'true');
    this.o.els.followBtn.classList.add('on');

    // Touch joystick: drag inside the base, knob follows, vector is camera-relative.
    const joy = this.o.els.joy;
    let joyId: number | null = null;
    const joyMove = (e: PointerEvent) => {
      const r = joy.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      if (Math.hypot(dx, dy) < 0.14) { dx = 0; dy = 0; }
      this.joyVec = { x: dx, z: dy };
      this.o.els.joyKnob.style.transform = `translate(${dx * 26}px, ${dy * 26}px)`;
      if (dx || dy) { this.path = []; this.pathBot = null; this.pathBotSince = 0; this.closeTalk(); this.stand(); this.o.kick(400); }
    };
    joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch { /* synthetic */ } joyMove(e); e.preventDefault(); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
    const joyEnd = (e: PointerEvent) => {
      if (e.pointerId !== joyId) return;
      joyId = null;
      this.joyVec = { x: 0, z: 0 };
      this.o.els.joyKnob.style.transform = '';
    };
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);
  }

  // ---------- per-frame step ----------

  /** Advance Marco by dt. Returns true while he (or a conversation) needs smooth frames.
   *  Low-performance devices get fixed substeps: a 2fps frame must not move Marco
   *  over a metre, overshoot a path waypoint, and oscillate forever. */
  step(dt: number): boolean {
    if (dt <= 0) return this.moving || !!this.talking;
    const n = Math.min(15, Math.max(1, Math.ceil(dt / (1 / 30))));
    let active = false;
    for (let i = 0; i < n; i++) active = this.stepOnce(dt / n) || active;
    return active;
  }

  private stepOnce(dt: number): boolean {
    if (dt <= 0) return this.moving || !!this.talking;
    const marco = this.o.marco;
    const root = marco.root;

    // Desired velocity: keys/joystick first, then the click-to-move path.
    let want = { x: 0, z: 0 };
    const input = this.inputVector();
    if (input) {
      const brisk = this.keys.has('shift');
      want = { x: input.x * (brisk ? BRISK : WALK), z: input.z * (brisk ? BRISK : WALK) };
    } else if (this.path.length) {
      const tgt = this.path[0];
      const dx = tgt.x - root.position.x;
      const dz = tgt.z - root.position.z;
      const d = Math.hypot(dx, dz);
      const last = this.path.length === 1;
      if (d < (last ? 0.14 : 0.38)) {
        this.path.shift();
        if (!this.path.length && this.pathBot) {
          const bot = this.pathBot;
          this.pathBot = null; this.pathBotSince = 0;
          this.openTalk(bot);
        }
      } else {
        // Ease into the final stop so arrival never jolts.
        const sp = last ? clamp(d * 2.2, 0.35, WALK) : WALK;
        want = { x: (dx / d) * sp, z: (dz / d) * sp };
      }
    }

    // Velocity smoothing: quick to start, gentle to stop, never a snap.
    const rate = Math.hypot(want.x, want.z) > this.speed ? 7 : 9;
    const k = 1 - Math.exp(-rate * dt);
    this.vel.x += (want.x - this.vel.x) * k;
    this.vel.z += (want.z - this.vel.z) * k;
    if (!want.x && !want.z && this.speed < 0.03) { this.vel.x = 0; this.vel.z = 0; }

    if (this.speed > 0.01 && !this.seated) {
      // Axis-separated integration: sliding along furniture and glass, never clipping.
      const nx = root.position.x + this.vel.x * dt;
      if (walkable(nx, root.position.z) || !walkable(root.position.x, root.position.z)) root.position.x = nx;
      else this.vel.x *= 0.4;
      const nz = root.position.z + this.vel.z * dt;
      if (walkable(root.position.x, nz) || !walkable(root.position.x, root.position.z)) root.position.z = nz;
      else this.vel.z *= 0.4;
      // Soft separation from bots: ease out of personal space instead of shoving.
      for (const a of this.o.agents) {
        if (a === marco) continue;
        const dx = root.position.x - a.root.position.x;
        const dz = root.position.z - a.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < BODY_GAP) {
          const push = ((BODY_GAP - d) / d) * Math.min(1, dt * 10);
          const px = root.position.x + dx * push;
          const pz = root.position.z + dz * push;
          if (walkable(px, pz)) { root.position.x = px; root.position.z = pz; }
        }
      }
    }

    // Facing: turn toward travel, or toward the bot in conversation.
    if (this.talking) {
      const bp = this.talking.root.position;
      root.rotation.y = angleLerp(root.rotation.y, Math.atan2(bp.x - root.position.x, bp.z - root.position.z), dt * 7);
    } else if (this.speed > 0.12) {
      root.rotation.y = angleLerp(root.rotation.y, Math.atan2(this.vel.x, this.vel.z), dt * 9);
    }

    // Pose + stride matched to ground speed.
    const sp = this.speed;
    marco.playerSpeed = clamp(sp / WALK, 0, 1.6);
    const wantPose = this.seated ? 'sit' : sp > 0.15 ? 'walk' : 'stand';
    if (wantPose !== this.pose) {
      this.pose = wantPose;
      marco.avatar.setPose(wantPose === 'sit' ? 'rest' : wantPose, wantPose === 'sit' ? this.seatedSeat : undefined);
    }

    // Crowd body, so walking bots give Marco the same personal space as each other.
    const b = marco.body;
    b.x = root.position.x; b.z = root.position.z;
    if (sp > 0.05) { b.hx = this.vel.x / sp; b.hz = this.vel.z / sp; }
    b.walking = sp > 0.15;
    b.room = openFloorAt(root.position.x, root.position.z);

    // Jump: smooth human arc, lands soft, never while seated.
    if (this.jumpV !== 0 || this.jumpY > 0) {
      this.jumpY += this.jumpV * dt;
      this.jumpV -= 9.0 * dt;
      if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; }
    }
    root.position.y = this.jumpY;
    // Portal rooms: stepping inside opens Dashboard / Invoicing.
    const portal = PORTALS.find((pt) => root.position.x > pt.trigger.x0 && root.position.x < pt.trigger.x1 && root.position.z > pt.trigger.z0 && root.position.z < pt.trigger.z1);
    if (portal && this.portalFired !== portal.id) {
      this.portalFired = portal.id;
      this.o.onPortal(portal.href, portal.label);
    } else if (!portal) this.portalFired = '';

    // If the bot strolled toward Marco (ambient life), start talking as soon as
    // they are in conversation range instead of walking to a stale spot.
    if (this.pathBot) {
      const bp = this.pathBot.root.position;
      // Reliability backstop: a blocked route never leaves Open chat silent.
      if (this.pathBotSince && performance.now() - this.pathBotSince > 30000) {
        const bot = this.pathBot; this.pathBot = null; this.pathBotSince = 0; this.path = []; this.openTalk(bot);
      }
      else if (Math.hypot(bp.x - root.position.x, bp.z - root.position.z) < TALK_R) {
        const bot = this.pathBot; this.pathBot = null; this.pathBotSince = 0; this.path = []; this.openTalk(bot);
      }
    }
    // Proximity prompt.
    this.updateNear();
    this.syncPrompt();

    // Destination marker fade (still under reduce motion).
    if (this.markerT > 0) {
      this.markerT = Math.max(0, this.markerT - dt);
      const mat = this.marker.material as THREE.MeshBasicMaterial;
      mat.opacity = this.o.reduced() ? (this.markerT > 0 ? 0.85 : 0) : Math.min(0.85, this.markerT * 1.4);
      if (!this.o.reduced()) {
        const s = 1 + (1 - Math.min(1, this.markerT)) * 0.35;
        this.marker.scale.set(s, s, 1);
      }
    }

    if (this.follow && (this.moving || this.talking)) {
      this.o.followCamera(root.position.x, root.position.z, dt, this.o.reduced());
    }
    return this.moving || !!this.talking || this.markerT > 0 || this.jumpY > 0;
  }

  private inputVector(): P | null {
    let ix = 0;
    let iz = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) iz -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) iz += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) ix -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) ix += 1;
    ix += this.joyVec.x;
    iz += this.joyVec.z;
    const m = Math.hypot(ix, iz);
    if (m < 0.05) return null;
    ix /= Math.max(1, m);
    iz /= Math.max(1, m);
    // Camera-relative: forward is where the camera looks, flattened to the floor.
    const cam = this.o.camera as THREE.PerspectiveCamera;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    return {
      x: right.x * ix - fwd.x * iz,
      z: right.z * ix - fwd.z * iz,
    };
  }

  private stand(): void {
    if (!this.seated) return;
    this.seated = false;
    this.o.marco.avatar.placeAccessory(null);
    this.pose = 'stand';
    this.o.marco.avatar.setPose('stand');
  }

  private sit(): void { this.sitAt(MARCO_SEAT); }
  private sitAt(seat: Seat): void {
    const root = this.o.marco.root;
    root.position.set(seat.pos.x, 0, seat.pos.z);
    root.rotation.y = seat.facing;
    this.vel.x = 0; this.vel.z = 0;
    this.path = [];
    this.seated = true;
    this.seatedSeat = seat;
    this.pose = 'sit';
    if (seat === MARCO_SEAT) this.o.marco.avatar.placeAccessory(MARCO_SEAT.deskItem!);
    this.o.marco.avatar.setPose('rest', seat);
    this.syncPrompt();
    this.o.kick(400);
  }

  private faceToward(x: number, z: number): void {
    const root = this.o.marco.root;
    root.rotation.y = Math.atan2(x - root.position.x, z - root.position.z);
  }

  private showMarker(p: P): void {
    this.marker.position.set(p.x, 0.02, p.z);
    this.marker.scale.set(1, 1, 1);
    this.markerT = 1.1;
    (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.85;
  }

  private updateNear(): void {
    let best: BotAgent | null = null;
    let bestD = this.near ? TALK_KEEP_R : TALK_R;
    for (const a of this.o.agents) {
      if (a.isLead) continue;
      const d = Math.hypot(a.root.position.x - this.pos.x, a.root.position.z - this.pos.z);
      if (d < bestD) { bestD = d; best = a; }
    }
    this.near = best;
    this.nearDesk = !this.seated && Math.hypot(MARCO_SEAT.pos.x - this.pos.x, MARCO_SEAT.pos.z - this.pos.z) < 1.35;
    this.nearSit = this.seated ? null : MARCO_SIT_SPOTS.find((sp) => Math.hypot(sp.seat.pos.x - this.pos.x, sp.seat.pos.z - this.pos.z) < 1.15) ?? null;
    this.nearBook = this.seated ? null : BOOK_SPOTS.find((b) => Math.hypot(b.pos.x - this.pos.x, b.pos.z - this.pos.z) < 1.25) ?? null;
  }

  private promptText = '';
  private syncPrompt(): void {
    const el = this.o.els.prompt;
    let text = '';
    if (!this.talking) {
      if (this.near) text = `Talk to ${this.near.member.shortName}`;
      else if (this.seated) text = 'Stand up';
      else if (this.nearBook) text = this.carryingBook ? 'Put the book back' : this.nearBook.label;
      else if (this.nearSit) text = this.nearSit.label;
      else if (this.nearDesk) text = 'Sit at your desk';
    }
    // Hint visibility is owned by the info toggle; never leave a bar with hidden text.
    this.o.els.hint.style.visibility = '';
    this.o.els.hint.style.opacity = this.talking ? '0' : '';
    if (text === this.promptText) return;
    this.promptText = text;
    el.hidden = !text;
    if (text) el.innerHTML = `<kbd>E</kbd><span>${text}</span>`;
  }
}
