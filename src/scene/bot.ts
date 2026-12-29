import * as THREE from 'three';
import { COLORS, type TeamMember } from '../team';
import { buildAccessory, buildFolder, MOUNT } from './accessories';
import { FACES } from './faces';
import { OUTFITS, DEFAULT_OUTFIT } from './outfits';
import type { Seat } from './layout';

export const SKIN = ['#efcfae', '#e0b48c', '#c99872', '#a8774f', '#87583a', '#f3d9bf', '#b98660'];
export const HAIR = ['#2b2420', '#4a3426', '#1f1c1a', '#6b4a32', '#3b2f2a', '#8a6a4a'];
export const PANTS = ['#4a423c', '#5a5048', '#3d3936', '#625a52'];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Ambient motion, not status (1.4.0). Bots with real work look busy, bots on a break look
 * relaxed, and none of it is ever read by the tag, the status dot, the card or the usage board:
 *  - 'type'  (real status working): mostly typing, with a mouse nudge, a glance and a sip.
 *  - 'busy'  (real status waiting): the look-busy desk loop (mouse, glance, sip, a short
 *            burst of typing, lean back) while the bot waits on Marco.
 *  - 'relax' (idle, on a sofa, stool or armchair): an occasional sip and a look around.
 *  - 'greet' (1.8.0, Yor at the front desk): standing tall, hands together, a look toward
 *            the doors now and then and a small wave. Ambient only, never a status.
 * Reduce motion or a low-end device (Avatar.calm / Avatar.ambientOn) turns the extra loops
 * off: 'type' falls back to plain typing (as before 1.4.0) and the others hold still.
 */
export type Pose = 'stand' | 'walk' | 'sit' | 'type' | 'rest' | 'present' | 'busy' | 'relax' | 'greet';

/** Length of one ambient desk loop in seconds. */
const AMBIENT_CYCLE = 17;

export const LEG = 0.2; // thigh and shin length
const STAND_HIP = LEG * 2 + 0.02;

/**
 * Blocky low-poly person. This class only holds the joints (empty groups); the body boxes
 * are drawn for all bots at once by BodyBatch, which reads these joints. Only 'walk',
 * 'type' and the ambient 'busy' and 'relax' loops animate; every other pose is frozen. Animation only
 * moves joints, so it never adds a draw call.
 */
export class Avatar {
  /** Reduce motion: the ambient loops hold still. */
  static calm = false;
  /** Off on the low quality tier (weak devices): same effect as calm, saves redraws. */
  static ambientOn = true;
  private static get still() { return Avatar.calm || !Avatar.ambientOn; }
  /** Seconds since start, shared by every bot so the loop is deterministic. */
  private static clock = 0;
  static advance(dt: number) { Avatar.clock += dt; }
  /**
   * The ambient loops are slow (a 17 s cycle) and only redraw on the slow idle tick, so
   * their pose is recomputed at most this often. Without it a camera drag recomputed
   * every relaxing bot's joints on every animation frame (the 1.4.0 phone drag regression).
   */
  private static readonly POSE_STEP = 0.1;
  private poseStep = -1;
  /** per-bot offset into the ambient loop, so bots never fidget in sync */
  private offset = 0;
  root = new THREE.Group();
  hips = new THREE.Group();
  head = new THREE.Group();
  armL = new THREE.Group();
  armR = new THREE.Group();
  legL = { hip: new THREE.Group(), knee: new THREE.Group() };
  legR = { hip: new THREE.Group(), knee: new THREE.Group() };
  colors: { skin: THREE.Color; shirt: THREE.Color; pants: THREE.Color; hair: THREE.Color; hair2: THREE.Color; accent: THREE.Color; shoe: THREE.Color };
  outfit = DEFAULT_OUTFIT;
  /** torso width: he 1, they 0.93, she 0.87 */
  build = 1;
  accessory: THREE.Group;
  mount: ReturnType<typeof mountOf>;
  private folder = buildFolder();
  private handSlot = new THREE.Group();
  hitbox: THREE.Mesh;
  pose: Pose = 'stand';
  private phase = 0;
  tagHeight = 1.2;
  private seatH = 0;

  constructor(public member: TeamMember, private world: THREE.Object3D) {
    const h = hash(member.botId);
    this.offset = (h % 1000) / 1000 * AMBIENT_CYCLE;
    this.outfit = OUTFITS[member.key] ?? DEFAULT_OUTFIT;
    const hairOverride = member.key === 'iggy' ? '#2a2a72' : member.key === 'marco' ? '#2a201c' : null;
    const hair2Override = member.key === 'iggy' ? '#f08a1e' : null;
    this.colors = {
      skin: new THREE.Color(FACES[member.key]?.skin ?? SKIN[h % SKIN.length]),
      hair: new THREE.Color(hairOverride ?? member.look?.hair ?? FACES[member.key]?.hair ?? HAIR[(h >>> 4) % HAIR.length]),
      hair2: new THREE.Color(hair2Override ?? member.look?.hair2 ?? member.look?.hair ?? FACES[member.key]?.hair ?? HAIR[(h >>> 4) % HAIR.length]),
      shirt: new THREE.Color(this.outfit.top),
      pants: new THREE.Color(this.outfit.bottom),
      accent: new THREE.Color(this.outfit.accent),
      shoe: new THREE.Color(this.outfit.shoe),
    };
    this.root.scale.setScalar(this.outfit.scale);
    this.build = this.outfit.build;
    const armX = 0.055 + 0.18 * this.build;

    this.root.add(this.hips);
    for (const [leg, x] of [[this.legL, -0.075], [this.legR, 0.075]] as const) {
      leg.hip.position.set(x, 0, 0);
      leg.knee.position.y = -LEG;
      leg.hip.add(leg.knee);
      this.hips.add(leg.hip);
    }
    for (const [arm, x] of [[this.armL, -armX], [this.armR, armX]] as const) {
      arm.position.set(x, 0.37, 0);
      this.hips.add(arm);
    }
    this.head.position.y = 0.43;
    this.hips.add(this.head);

    // Hitbox for clicks. Invisible (no draw call); the raycaster still hits it.
    this.hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.4, 0.62), new THREE.MeshBasicMaterial());
    this.hitbox.visible = false;
    this.hitbox.position.y = 0.72;
    this.hitbox.userData.botId = member.botId;
    this.root.add(this.hitbox);

    this.accessory = buildAccessory(member.accessory);
    this.mount = mountOf(member);
    this.handSlot.position.set(0, -0.33, 0.05);
    this.armL.add(this.handSlot);
    if (this.mount === 'head') {
      this.accessory.position.set(0, 0.25, 0);
      this.head.add(this.accessory);
    } else if (this.mount === 'shoulder') {
      this.accessory.position.set(0.16, 0.42, -0.02);
      this.hips.add(this.accessory);
    } else {
      this.handSlot.add(this.accessory);
    }
    this.folder.position.set(0, -0.33, 0.08);
    this.folder.visible = false;
    this.armR.add(this.folder);

    this.setPose('stand');
  }

  /** Sets a pose. Static poses are applied once here and then never touched per frame. */
  setPose(p: Pose, seat?: Seat) {
    this.pose = p;
    this.poseStep = -1;
    this.phase = 0;
    if (seat) this.seatH = seat.seatH;
    const sitting = p === 'sit' || p === 'type' || p === 'rest' || p === 'busy' || p === 'relax';
    const hipY = sitting ? this.seatH + 0.035 : STAND_HIP;
    this.hips.position.set(0, hipY, sitting ? -0.02 : 0);
    for (const leg of [this.legL, this.legR]) {
      leg.hip.rotation.set(sitting ? -Math.PI / 2 : 0, 0, 0);
      leg.knee.rotation.set(sitting ? Math.PI / 2 : 0, 0, 0);
    }
    this.armL.rotation.set(0, 0, 0);
    this.armR.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.hips.rotation.set(0, 0, 0);
    if (p === 'sit' || p === 'relax') {
      this.armL.rotation.x = -0.55;
      this.armR.rotation.x = -0.55;
      this.armL.rotation.z = 0.08;
      this.armR.rotation.z = -0.08;
    } else if (p === 'type' || p === 'rest' || p === 'busy') {
      this.armL.rotation.x = -1.05;
      this.armR.rotation.x = -1.05;
    } else if (p === 'present') {
      this.armR.rotation.x = -1.2;
      this.armL.rotation.x = -0.2;
    } else if (p === 'stand') {
      this.armL.rotation.z = 0.05;
      this.armR.rotation.z = -0.05;
    } else if (p === 'greet') {
      this.greetRest();
    }
    // keep hand-held items level
    this.handSlot.rotation.x = -this.armL.rotation.x;
    this.tagHeight = sitting ? this.seatH + 0.035 + 0.43 + 0.36 + 0.14 : STAND_HIP + 0.43 + 0.36 + 0.14;
  }

  /** Hand items rest on the desk while working, and go back to the hand otherwise. */
  placeAccessory(onDesk: Seat['deskItem'] | null) {
    if (this.mount !== 'hand') return;
    if (onDesk) {
      this.world.add(this.accessory);
      this.accessory.position.set(onDesk.x, onDesk.y, onDesk.z);
      this.accessory.rotation.set(0, onDesk.rot, 0);
    } else {
      this.handSlot.add(this.accessory);
      this.accessory.position.set(0, 0, 0);
      this.accessory.rotation.set(0, 0, 0);
    }
  }

  carryFolder(on: boolean) {
    this.folder.visible = on;
  }

  /** Returns true when something moved and the frame needs a redraw. */
  update(dt: number): boolean {
    if (this.pose === 'walk') {
      this.phase += dt * 9;
      const s = Math.sin(this.phase);
      this.legL.hip.rotation.x = s * 0.55;
      this.legR.hip.rotation.x = -s * 0.55;
      this.legL.knee.rotation.x = Math.max(0, -s) * 0.6;
      this.legR.knee.rotation.x = Math.max(0, s) * 0.6;
      this.armL.rotation.x = -s * 0.45;
      this.armR.rotation.x = this.folder.visible ? -0.9 : s * 0.45;
      this.handSlot.rotation.x = -this.armL.rotation.x;
      // No hip bounce: the body glides level while the legs swing.
      return true;
    } else if (this.pose === 'type') {
      this.phase += dt * 14;
      if (Avatar.still) {
        this.armL.rotation.x = -1.05 + Math.sin(this.phase) * 0.06;
        this.armR.rotation.x = -1.05 + Math.sin(this.phase + 2.1) * 0.06;
      } else this.working();
      return true;
    } else if (this.pose === 'busy' || this.pose === 'relax' || this.pose === 'greet') {
      // Still (Reduce motion or low tier): the pose is applied once and then left alone.
      const step = Avatar.still ? -2 : Math.floor(Avatar.clock / Avatar.POSE_STEP);
      if (step === this.poseStep) return false;
      this.poseStep = step;
      if (this.pose === 'busy') this.ambient(); else if (this.pose === 'relax') this.relax(); else this.greet();
      return !Avatar.still;
    }
    return false;
  }

  /**
   * The ambient desk loop. Pure function of the shared clock, so it costs nothing to
   * skip frames: the render loop only redraws it on its slow idle tick (2 to 3 per
   * second, 1 per second after 8 s), never at 60 fps on its own.
   */
  private ambient() {
    const arms = (l: number, r: number) => { this.armL.rotation.x = l; this.armR.rotation.x = r; };
    this.head.rotation.set(0, 0, 0);
    this.hips.rotation.x = 0;
    this.armL.rotation.z = 0;
    this.armR.rotation.z = 0;
    arms(-1.05, -1.05);
    if (Avatar.still) { this.handSlot.rotation.x = -this.armL.rotation.x; return; }
    const t = (Avatar.clock + this.offset) % AMBIENT_CYCLE;
    const ease = (a: number, b: number) => { const k = Math.min(1, Math.max(0, Math.min(t - a, b - t) / 0.6)); return k * k * (3 - 2 * k); };
    if (t < 5) {
      // mouse: the right hand nudges side to side
      this.armR.rotation.z = Math.sin(t * 5.3) * 0.07 * ease(0, 5);
      this.head.rotation.y = -0.08 * ease(0, 5);
    } else if (t < 7.5) {
      // glance at the monitor, then away and back
      this.head.rotation.y = 0.32 * ease(5, 7.5);
      this.head.rotation.x = -0.06 * ease(5, 7.5);
    } else if (t < 10.5) {
      // sip of coffee: left hand up to the mouth, head tips back a touch
      const k = ease(7.5, 10.5);
      this.armL.rotation.x = -1.05 - 1.05 * k;
      this.armL.rotation.z = 0.25 * k;
      this.head.rotation.x = -0.12 * k;
    } else if (t < 13) {
      // short burst of typing
      const k = ease(10.5, 13);
      arms(-1.05 + Math.sin(t * 13) * 0.05 * k, -1.05 + Math.sin(t * 13 + 2.1) * 0.05 * k);
    } else {
      // lean back, hands drop to the lap
      const k = ease(13, AMBIENT_CYCLE);
      this.hips.rotation.x = -0.1 * k;
      arms(-1.05 + 0.5 * k, -1.05 + 0.5 * k);
      this.head.rotation.x = 0.05 * k;
    }
    this.handSlot.rotation.x = -this.armL.rotation.x;
  }

  private ease(t: number, a: number, b: number) {
    const k = Math.min(1, Math.max(0, Math.min(t - a, b - t) / 0.6));
    return k * k * (3 - 2 * k);
  }

  /** Working: typing most of the cycle, then a mouse nudge, a glance at the screen and a sip. */
  private working() {
    const t = (Avatar.clock + this.offset) % AMBIENT_CYCLE;
    this.head.rotation.set(0, 0, 0);
    this.armL.rotation.z = 0;
    this.armR.rotation.z = 0;
    this.armL.rotation.x = -1.05 + Math.sin(this.phase) * 0.06;
    this.armR.rotation.x = -1.05 + Math.sin(this.phase + 2.1) * 0.06;
    if (t >= 9 && t < 11.5) {
      const k = this.ease(t, 9, 11.5);
      this.armR.rotation.x = -1.05;
      this.armR.rotation.z = Math.sin(t * 5.3) * 0.07 * k;
      this.head.rotation.y = 0.22 * k;
    } else if (t >= 11.5 && t < 14) {
      const k = this.ease(t, 11.5, 14);
      this.armL.rotation.x = -1.05 - 1.05 * k;
      this.armL.rotation.z = 0.25 * k;
      this.head.rotation.x = -0.12 * k;
    }
    this.handSlot.rotation.x = -this.armL.rotation.x;
  }

  /** Front desk, at rest: standing tall with the hands loosely together in front. */
  private greetRest() {
    this.head.rotation.set(0, 0, 0);
    this.armL.rotation.set(-0.42, 0, 0.2);
    this.armR.rotation.set(-0.42, 0, -0.2);
    this.handSlot.rotation.x = -this.armL.rotation.x;
  }

  /** Front desk: a look toward the doors, a glance back at the room, and a small wave. */
  private greet() {
    this.greetRest();
    if (Avatar.still) return;
    const t = (Avatar.clock + this.offset) % (AMBIENT_CYCLE + 3);
    if (t < 5) this.head.rotation.y = 0.3 * this.ease(t, 0, 5);
    else if (t >= 7 && t < 9.5) {
      // small wave with the right hand, elbow out, palm toward the doors
      const k = this.ease(t, 7, 9.5);
      this.armR.rotation.x = -0.42 - 2.1 * k;
      this.armR.rotation.z = -0.2 - 0.25 * k + Math.sin(t * 9) * 0.18 * k;
      this.head.rotation.x = -0.05 * k;
    } else if (t >= 12 && t < 16) this.head.rotation.y = -0.35 * this.ease(t, 12, 16);
  }

  /** On a break: hands in the lap, a slow look around and now and then a sip. */
  private relax() {
    this.head.rotation.set(0, 0, 0);
    this.armL.rotation.set(-0.55, 0, 0.08);
    this.armR.rotation.set(-0.55, 0, -0.08);
    if (!Avatar.still) {
      const t = (Avatar.clock + this.offset * 1.3) % (AMBIENT_CYCLE + 4);
      if (t < 6) this.head.rotation.y = 0.35 * this.ease(t, 0, 6);
      else if (t >= 9 && t < 12) {
        const k = this.ease(t, 9, 12);
        this.armL.rotation.x = -0.55 - 1.4 * k;
        this.armL.rotation.z = 0.08 + 0.2 * k;
        this.head.rotation.x = -0.1 * k;
      } else if (t >= 14 && t < 18) this.head.rotation.y = -0.25 * this.ease(t, 14, 18);
    }
    this.handSlot.rotation.x = -this.armL.rotation.x;
  }
}


function mountOf(m: TeamMember) {
  return MOUNT[m.accessory];
}
