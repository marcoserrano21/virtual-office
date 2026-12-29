import * as THREE from 'three';
import { FLOOR, LOBBY, GLASS, OFFICES, KILLUA_OFFICE, DESKS, MARCO_DESK } from './layout';

/** First-person walk (Marco, Dec 28): same office, same design, camera at Marco's eyes.
 *  V toggles birds-eye. Pointer-lock mouse look is non-inverted. */
export interface FirstPersonOpts {
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  start: () => { x: number; z: number; yaw: number };
  colliders: () => { x: number; z: number }[];
  onInteract: () => void;
  dialogueOpen: () => boolean;
  reduced: () => boolean;
  kick: (ms?: number) => void;
  onNear?: (name: string | null) => void;
  nearName?: () => string | null;
  onBump?: () => void;
  onMove?: (x: number, z: number) => void;
  onStep?: (sprint: boolean) => void;
  onLand?: (hard: boolean) => void;
}

export const FP_EYE = 1.08; // chibi eye height: standing bot ~1.21 tall, desk 0.42, glass door 2.3, wall 3
const EYE = FP_EYE;
export class FirstPerson {
  active = false;
  private o: FirstPersonOpts;
  private pos = new THREE.Vector3(3, EYE, 11);
  private yaw = Math.PI;
  private pitch = 0;
  private vy = 0;
  private keys = new Set<string>();
  private joy = { x: 0, y: 0 };
  private drag: { id: number; x: number; y: number } | null = null;
  private bob = 0;
  private vel = { x: 0, z: 0 };
  private mouseDrag: { x: number; y: number } | null = null;
  private lastNear: string | null | undefined;
  private crouchHeld = false;
  private eyeNow = EYE;
  private lastBump = 0;
  sensitivity = 1;
  invertY = false;
  paused = false;
  private coyote = 0; private jumpBuffer = 0; private grounded = true;
  private landDip = 0; private fovBase = 62; private stepAcc = 0;

  constructor(o: FirstPersonOpts) {
    this.o = o;
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift', 'control', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) { this.keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
      if (k === ' ' && !this.o.dialogueOpen()) { this.jump(); e.preventDefault(); }
      if (k === 'e' && !e.repeat && !this.o.dialogueOpen()) this.o.onInteract();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.active || document.pointerLockElement !== this.o.canvas || this.o.dialogueOpen()) return;
      this.yaw -= e.movementX * 0.0022 * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (this.invertY ? 1 : -1) * e.movementY * 0.0022 * this.sensitivity, -1.2, 1.2); // non-inverted default
      this.o.kick(120);
    });
    this.o.canvas.addEventListener('click', () => {
      if (this.active && !this.o.dialogueOpen() && matchMedia('(pointer:fine)').matches && document.pointerLockElement !== this.o.canvas) {
        // Pointer lock can reject (iframe/permission); drag-look below is the fallback, never a dead camera.
        try { const r = this.o.canvas.requestPointerLock({ unadjustedMovement: true } as PointerLockOptions) as unknown as Promise<void> | undefined; r?.catch?.(() => { try { this.o.canvas.requestPointerLock(); } catch { /* drag look */ } }); }
        catch { try { this.o.canvas.requestPointerLock(); } catch { /* drag look */ } }
      }
    });
    this.o.canvas.addEventListener('pointerdown', (e) => {
      if (this.active && e.pointerType === 'mouse' && document.pointerLockElement !== this.o.canvas) this.mouseDrag = { x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', (e) => {
      if (!this.active || !this.mouseDrag || this.o.dialogueOpen()) return;
      this.yaw -= (e.clientX - this.mouseDrag.x) * 0.004 * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (this.invertY ? 1 : -1) * (e.clientY - this.mouseDrag.y) * 0.004, -1.2, 1.2);
      this.mouseDrag = { x: e.clientX, y: e.clientY }; this.o.kick(120);
    });
    addEventListener('pointerup', () => { this.mouseDrag = null; });
    this.o.canvas.addEventListener('wheel', (e) => {
      if (!this.active) return;
      const c = this.o.camera;
      c.fov = THREE.MathUtils.clamp(c.fov + Math.sign(e.deltaY) * 3, 40, 75); // scroll zoom lens
      c.updateProjectionMatrix();
      this.o.kick(120);
    }, { passive: true });
    // Mobile right-half drag look.
    this.o.canvas.addEventListener('pointerdown', (e) => {
      if (this.active && e.pointerType !== 'mouse' && e.clientX > innerWidth / 2) {
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    });
    this.o.canvas.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      this.yaw -= (e.clientX - this.drag.x) * 0.005 * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (this.invertY ? 1 : -1) * (e.clientY - this.drag.y) * 0.005, -1.2, 1.2);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.o.kick(120);
    });
    const end = (e: PointerEvent) => { if (this.drag?.id === e.pointerId) this.drag = null; };
    this.o.canvas.addEventListener('pointerup', end);
    this.o.canvas.addEventListener('pointercancel', end);
  }

  setJoystick(x: number, y: number) { this.joy = { x, y }; }
  setCrouch(on: boolean) { this.crouchHeld = on; this.o.kick(300); }
  get crouching() { return this.crouchHeld || this.keys.has('control'); }
  get position() { return this.pos; }
  jump() { this.jumpBuffer = 0.14; this.o.kick(300); } // buffered: press just before landing still jumps
  get yawNow() { return this.yaw; }
  restore(x: number, z: number, yaw: number) { this.pos.set(x, EYE, z); this.yaw = yaw; this.apply(); }
  get facing() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }
  get eyeHeight() { return this.pos.y; }
  recenter() { this.pitch = 0; this.apply(); this.o.kick(200); }

  enable() {
    this.fovBase = this.o.camera.fov;
    const s = this.o.start();
    this.pos.set(s.x, EYE, s.z);
    this.yaw = s.yaw;
    this.pitch = 0;
    this.active = true;
    document.body.classList.add('fp-on');
    this.apply();
    this.o.kick(600);
  }
  disable() {
    this.active = false;
    this.keys.clear(); this.vel = { x: 0, z: 0 }; this.lastNear = undefined; this.o.onNear?.(null);
    this.joy = { x: 0, y: 0 };
    document.body.classList.remove('fp-on');
    if (document.pointerLockElement) document.exitPointerLock();
  }
  private apply() {
    const c = this.o.camera;
    c.position.copy(this.pos);
    c.rotation.order = 'YXZ';
    c.rotation.set(this.pitch, this.yaw, 0);
  }
  step(dt: number): boolean {
    if (!this.active || dt <= 0 || this.paused) return false;
    if (this.keys.has('arrowleft')) this.yaw += dt * 1.9;
    if (this.keys.has('arrowright')) this.yaw -= dt * 1.9;
    if (this.keys.has('arrowup')) this.pitch = THREE.MathUtils.clamp(this.pitch + dt * 1.4, -1.2, 1.2);
    if (this.keys.has('arrowdown')) this.pitch = THREE.MathUtils.clamp(this.pitch - dt * 1.4, -1.2, 1.2);
    const sprint = this.keys.has('shift') ? 1.7 : 1;
    const speed = 2.3 * sprint * (this.crouching ? 0.55 : 1);
    let f = (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0) - this.joy.y;
    let r = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0) + this.joy.x;
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // Camera forward on XZ is (-sin yaw, -cos yaw); right is (cos yaw, -sin yaw).
    const tx = (-sin * f + cos * r) * speed, tz = (-cos * f - sin * r) * speed;
    const rate = len > 0.05 ? 11 : 8; const blend = 1 - Math.exp(-rate * dt); // game feel: snappy start, gentle stop (Animal Crossing / BOTW DNA)
    this.vel.x += (tx - this.vel.x) * blend; this.vel.z += (tz - this.vel.z) * blend;
    const preX = this.pos.x + this.vel.x * dt, preZ = this.pos.z + this.vel.z * dt;
    this.pos.x = preX; this.pos.z = preZ;
    // Bounds: main floor plus lobby wing, inset so the eye never clips walls.
    if (this.pos.z > FLOOR.z1) {
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, LOBBY.x0 + 0.45, LOBBY.x1 - 0.45);
      this.pos.z = Math.min(this.pos.z, LOBBY.z1 - 0.45);
    } else {
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, FLOOR.x0 + 0.45, FLOOR.x1 - 0.45);
      this.pos.z = Math.max(this.pos.z, FLOOR.z0 + 0.45);
    }
    // Glass fronts + partitions + desks: solid except real door gaps (readable doors).
    const R = 0.32;
    const doors: [number, number][] = [[GLASS.doorX0, GLASS.doorX1], ...OFFICES.map((o): [number, number] => [o.doorX0, o.doorX1]), [KILLUA_OFFICE.doorX0, KILLUA_OFFICE.doorX1]];
    if (Math.abs(this.pos.z - GLASS.z) < R && !doors.some(([a, b]) => this.pos.x > a + 0.18 && this.pos.x < b - 0.18)) {
      this.pos.z = GLASS.z + (this.pos.z >= GLASS.z ? R : -R);
    }
    if (this.pos.z < GLASS.z && Math.abs(this.pos.x - GLASS.x) < R) this.pos.x = GLASS.x + (this.pos.x >= GLASS.x ? R : -R);
    if (this.pos.z < GLASS.z) for (const o of OFFICES) if (Math.abs(this.pos.x - o.x1) < R) this.pos.x = o.x1 + (this.pos.x >= o.x1 ? R : -R);
    for (const d of [...DESKS, MARCO_DESK]) {
      const hw = d.w / 2 + R, hd = 0.42 + R;
      if (Math.abs(this.pos.x - d.x) < hw && Math.abs(this.pos.z - d.z) < hd) {
        const px = hw - Math.abs(this.pos.x - d.x), pz = hd - Math.abs(this.pos.z - d.z);
        if (px < pz) this.pos.x = d.x + (this.pos.x >= d.x ? hw : -hw); else this.pos.z = d.z + (this.pos.z >= d.z ? hd : -hd);
      }
    }
    // Character colliders: gentle push-out, no walking through people.
    for (const c of this.o.colliders()) {
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < 0.45 * 0.45) {
        const d = Math.sqrt(d2);
        this.pos.x = c.x + (dx / d) * 0.45;
        this.pos.z = c.z + (dz / d) * 0.45;
      }
    }
    // Wall feedback: collision ate intended motion -> slow + bump cue (vignette in main).
    if (len > 0.2 && Math.hypot(this.pos.x - preX, this.pos.z - preZ) > 0.004) {
      this.vel.x *= 0.35; this.vel.z *= 0.35;
      const nowMs = performance.now();
      if (nowMs - this.lastBump > 450) { this.lastBump = nowMs; this.o.onBump?.(); }
    }
    // Crouch: hold CTRL (or mobile button), eye 1.08 -> 0.72 smoothly, release stands.
    const eyeTarget = this.crouching ? 0.72 : EYE;
    this.eyeNow = this.o.reduced() ? eyeTarget : this.eyeNow + (eyeTarget - this.eyeNow) * (1 - Math.exp(-8 * dt));
    // Jump: coyote time + input buffering + landing dip (platformer DNA, cozy scale).
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
      this.vy = 2.9; this.grounded = false; this.jumpBuffer = 0; this.coyote = 0;
    }
    if (!this.grounded || this.vy !== 0) {
      const fall = this.vy;
      this.vy -= 10.5 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= this.eyeNow) {
        this.pos.y = this.eyeNow; this.vy = 0; this.grounded = true;
        if (!this.o.reduced()) this.landDip = Math.min(0.05, Math.abs(fall) * 0.014);
        this.o.onLand?.(Math.abs(fall) > 2.4);
      }
    } else this.pos.y = this.eyeNow;
    this.landDip *= Math.exp(-9 * dt);
    this.pos.y -= this.landDip;
    // Sprint FOV kick + footsteps, both off under reduced motion.
    const sprinting = this.keys.has('shift') && len > 0.3 && !this.crouching;
    const cam = this.o.camera;
    const fovT = this.fovBase + (sprinting && !this.o.reduced() ? 5 : 0);
    if (Math.abs(cam.fov - fovT) > 0.05) { cam.fov += (fovT - cam.fov) * (1 - Math.exp(-6 * dt)); cam.updateProjectionMatrix(); }
    if (len > 0.1 && this.grounded) {
      this.stepAcc += Math.hypot(this.vel.x, this.vel.z) * dt;
      if (this.stepAcc > (sprinting ? 1.5 : 1.05)) { this.stepAcc = 0; this.o.onStep?.(sprinting); }
    }
    const moving = len > 0.05;
    if (moving && !this.o.reduced() && this.vy === 0) {
      this.bob += dt * speed * 2.2;
      this.pos.y = this.eyeNow + Math.sin(this.bob) * 0.015;
    }
    this.apply();
    this.o.onMove?.(this.pos.x, this.pos.z);
    const near = this.o.dialogueOpen() ? null : this.o.nearName?.() ?? null;
    if (near !== this.lastNear) { this.lastNear = near; this.o.onNear?.(near); }
    return true; // FP always wants frames while active (look/move/jump)
  }
}
