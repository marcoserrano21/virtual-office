import * as THREE from 'three';
import { FLOOR, LOBBY } from './layout';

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
}

const EYE = 1.55;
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

  constructor(o: FirstPersonOpts) {
    this.o = o;
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift'].includes(k)) this.keys.add(k);
      if (k === ' ' && !this.o.dialogueOpen()) { this.jump(); e.preventDefault(); }
      if (k === 'e' && !this.o.dialogueOpen()) this.o.onInteract();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.active || document.pointerLockElement !== this.o.canvas || this.o.dialogueOpen()) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0022, -1.2, 1.2); // non-inverted
      this.o.kick(120);
    });
    this.o.canvas.addEventListener('click', () => {
      if (this.active && !this.o.dialogueOpen() && matchMedia('(pointer:fine)').matches) {
        this.o.canvas.requestPointerLock();
      }
    });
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
      this.yaw -= (e.clientX - this.drag.x) * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch - (e.clientY - this.drag.y) * 0.005, -1.2, 1.2);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.o.kick(120);
    });
    const end = (e: PointerEvent) => { if (this.drag?.id === e.pointerId) this.drag = null; };
    this.o.canvas.addEventListener('pointerup', end);
    this.o.canvas.addEventListener('pointercancel', end);
  }

  setJoystick(x: number, y: number) { this.joy = { x, y }; }
  get position() { return this.pos; }
  jump() { if (this.pos.y <= EYE + 0.01) this.vy = 3.4; }

  enable() {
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
    this.keys.clear();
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
    if (!this.active || dt <= 0) return false;
    const sprint = this.keys.has('shift') ? 1.8 : 1;
    const speed = 3.2 * sprint;
    let f = (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0) - this.joy.y;
    let r = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0) + this.joy.x;
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // Camera forward on XZ is (-sin yaw, -cos yaw); right is (cos yaw, -sin yaw).
    this.pos.x += (-sin * f + cos * r) * speed * dt;
    this.pos.z += (-cos * f - sin * r) * speed * dt;
    // Bounds: main floor plus lobby wing, inset so the eye never clips walls.
    if (this.pos.z > FLOOR.z1) {
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, LOBBY.x0 + 0.45, LOBBY.x1 - 0.45);
      this.pos.z = Math.min(this.pos.z, LOBBY.z1 - 0.45);
    } else {
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, FLOOR.x0 + 0.45, FLOOR.x1 - 0.45);
      this.pos.z = Math.max(this.pos.z, FLOOR.z0 + 0.45);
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
    // Jump gravity.
    if (this.vy !== 0 || this.pos.y > EYE) {
      this.vy -= 9.8 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= EYE) { this.pos.y = EYE; this.vy = 0; }
    }
    const moving = len > 0.05;
    if (moving && !this.o.reduced() && this.pos.y <= EYE + 0.01) {
      this.bob += dt * speed * 2.2;
      this.pos.y = EYE + Math.sin(this.bob) * 0.02;
    } else if (this.pos.y <= EYE + 0.03 && this.vy === 0) this.pos.y = EYE;
    this.apply();
    return true; // FP always wants frames while active (look/move/jump)
  }
}
