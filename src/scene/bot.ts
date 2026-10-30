import * as THREE from 'three';
import { COLORS, type TeamMember } from '../team';
import { buildAccessory, buildFolder, MOUNT } from './accessories';
import { box, mat, P } from './materials';
import type { Seat } from './layout';

const SKIN = ['#efcfae', '#e0b48c', '#c99872', '#a8774f', '#87583a', '#f3d9bf', '#b98660'];
const HAIR = ['#2b2420', '#4a3426', '#1f1c1a', '#6b4a32', '#3b2f2a', '#8a6a4a'];
const PANTS = ['#4a423c', '#5a5048', '#3d3936', '#625a52'];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Pose = 'stand' | 'walk' | 'sit' | 'type' | 'rest' | 'present';

const LEG = 0.2; // thigh and shin length
const STAND_HIP = LEG * 2 + 0.02;

/** Blocky low-poly person. Only 'walk' and 'type' animate; every other pose is frozen. */
export class Avatar {
  root = new THREE.Group();
  private hips = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private legL = { hip: new THREE.Group(), knee: new THREE.Group() };
  private legR = { hip: new THREE.Group(), knee: new THREE.Group() };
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
    const skin = mat(SKIN[h % SKIN.length]);
    const hair = mat(HAIR[(h >>> 4) % HAIR.length]);
    const shirt = mat(COLORS[member.color]);
    const pants = mat(PANTS[(h >>> 8) % PANTS.length]);
    const shoe = mat('#2e2723');

    this.root.add(this.hips);
    // legs
    for (const [leg, x] of [[this.legL, -0.075], [this.legR, 0.075]] as const) {
      leg.hip.position.set(x, 0, 0);
      const thigh = box(0.13, LEG, 0.14, pants);
      thigh.position.y = -LEG / 2;
      leg.hip.add(thigh);
      leg.knee.position.y = -LEG;
      const shin = box(0.125, LEG, 0.135, pants);
      shin.position.y = -LEG / 2;
      const foot = box(0.13, 0.05, 0.19, shoe);
      foot.position.set(0, -LEG + 0.005, 0.03);
      leg.knee.add(shin, foot);
      leg.hip.add(leg.knee);
      this.hips.add(leg.hip);
    }
    // torso
    const torso = box(0.36, 0.4, 0.21, shirt);
    torso.position.y = 0.2;
    const collar = box(0.2, 0.03, 0.18, skin);
    collar.position.y = 0.41;
    this.hips.add(torso, collar);
    // arms
    for (const [arm, x] of [[this.armL, -0.235], [this.armR, 0.235]] as const) {
      arm.position.set(x, 0.37, 0);
      const sleeve = box(0.11, 0.2, 0.12, shirt);
      sleeve.position.y = -0.09;
      const fore = box(0.1, 0.14, 0.11, skin);
      fore.position.y = -0.26;
      arm.add(sleeve, fore);
      this.hips.add(arm);
    }
    // head
    this.head.position.y = 0.43;
    const skull = box(0.28, 0.27, 0.27, skin);
    skull.position.y = 0.135;
    const hairTop = box(0.3, 0.07, 0.29, hair);
    hairTop.position.set(0, 0.28, -0.005);
    const hairBack = box(0.3, 0.2, 0.06, hair);
    hairBack.position.set(0, 0.17, -0.13);
    const eyeMat = mat('#2a2421');
    const eyeL = box(0.04, 0.045, 0.01, eyeMat, { cast: false });
    eyeL.position.set(-0.065, 0.15, 0.137);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.065;
    const cheek = mat('#d99a83');
    const chL = box(0.04, 0.02, 0.01, cheek, { cast: false });
    chL.position.set(-0.095, 0.1, 0.136);
    const chR = chL.clone();
    chR.position.x = 0.095;
    this.head.add(skull, hairTop, hairBack, eyeL, eyeR, chL, chR);
    this.hips.add(this.head);

    // hitbox for clicks
    this.hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 1.15, 0.55),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    );
    this.hitbox.position.y = 0.58;
    this.hitbox.userData.botId = member.botId;
    this.root.add(this.hitbox);

    // accessory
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

  update(dt: number) {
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
      this.hips.position.y = STAND_HIP + Math.abs(Math.cos(this.phase)) * 0.025;
    } else if (this.pose === 'type') {
      this.phase += dt * 14;
      this.armL.rotation.x = -1.05 + Math.sin(this.phase) * 0.06;
      this.armR.rotation.x = -1.05 + Math.sin(this.phase + 2.1) * 0.06;
    }
  }
}

function mountOf(m: TeamMember) {
  return MOUNT[m.accessory];
}

export { P };
