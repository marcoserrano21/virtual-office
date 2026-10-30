import * as THREE from 'three';
import { COLORS, type TeamMember } from '../team';
import { buildAccessory, buildFolder, MOUNT } from './accessories';
import { FEAT } from './hair';
import type { Seat } from './layout';

export const SKIN = ['#efcfae', '#e0b48c', '#c99872', '#a8774f', '#87583a', '#f3d9bf', '#b98660'];
export const HAIR = ['#2b2420', '#4a3426', '#1f1c1a', '#6b4a32', '#3b2f2a', '#8a6a4a'];
export const PANTS = ['#4a423c', '#5a5048', '#3d3936', '#625a52'];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Pose = 'stand' | 'walk' | 'sit' | 'type' | 'rest' | 'present';

export const LEG = 0.2; // thigh and shin length
const STAND_HIP = LEG * 2 + 0.02;

/**
 * Blocky low-poly person. This class only holds the joints (empty groups); the body boxes
 * are drawn for all bots at once by BodyBatch, which reads these joints. Only 'walk' and
 * 'type' animate; every other pose is frozen.
 */
export class Avatar {
  root = new THREE.Group();
  hips = new THREE.Group();
  head = new THREE.Group();
  armL = new THREE.Group();
  armR = new THREE.Group();
  legL = { hip: new THREE.Group(), knee: new THREE.Group() };
  legR = { hip: new THREE.Group(), knee: new THREE.Group() };
  colors: { skin: THREE.Color; shirt: THREE.Color; pants: THREE.Color; hair: THREE.Color; hair2: THREE.Color };
  /** bitmask of hair pieces (see FEAT) */
  style = 0;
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
    this.colors = {
      skin: new THREE.Color(SKIN[h % SKIN.length]),
      hair: new THREE.Color(member.look?.hair ?? HAIR[(h >>> 4) % HAIR.length]),
      hair2: new THREE.Color(member.look?.hair2 ?? member.look?.hair ?? HAIR[(h >>> 4) % HAIR.length]),
      shirt: new THREE.Color(COLORS[member.color]),
      pants: new THREE.Color(PANTS[(h >>> 8) % PANTS.length]),
    };

    for (const p of member.look?.pieces ?? ['short']) this.style |= FEAT[p];
    this.build = member.pronouns === 'she' ? 0.87 : member.pronouns === 'they' ? 0.93 : 1;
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
    this.hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.45, 0.8), new THREE.MeshBasicMaterial());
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
    this.phase = 0;
    if (seat) this.seatH = seat.seatH;
    const sitting = p === 'sit' || p === 'type' || p === 'rest';
    const hipY = sitting ? this.seatH + 0.035 : STAND_HIP;
    this.hips.position.set(0, hipY, sitting ? -0.02 : 0);
    for (const leg of [this.legL, this.legR]) {
      leg.hip.rotation.set(sitting ? -Math.PI / 2 : 0, 0, 0);
      leg.knee.rotation.set(sitting ? Math.PI / 2 : 0, 0, 0);
    }
    this.armL.rotation.set(0, 0, 0);
    this.armR.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    if (p === 'sit') {
      this.armL.rotation.x = -0.55;
      this.armR.rotation.x = -0.55;
      this.armL.rotation.z = 0.08;
      this.armR.rotation.z = -0.08;
    } else if (p === 'type' || p === 'rest') {
      this.armL.rotation.x = -1.05;
      this.armR.rotation.x = -1.05;
    } else if (p === 'present') {
      this.armR.rotation.x = -1.2;
      this.armL.rotation.x = -0.2;
    } else if (p === 'stand') {
      this.armL.rotation.z = 0.05;
      this.armR.rotation.z = -0.05;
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
      this.armL.rotation.x = -1.05 + Math.sin(this.phase) * 0.06;
      this.armR.rotation.x = -1.05 + Math.sin(this.phase + 2.1) * 0.06;
      return true;
    }
    return false;
  }
}

function mountOf(m: TeamMember) {
  return MOUNT[m.accessory];
}
