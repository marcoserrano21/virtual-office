import type * as THREE from 'three';
import type { BotState, TeamMember } from '../team';
import { Avatar } from './bot';
import { SEATS, MARCO_SEAT, HANDOFF_SPOTS, claimBreakSpot, releaseBreakSpot, pathBetween, type Seat, type BreakSpot, type P } from './layout';

const SPEED = 1.7;
const TURN = 10;
const HANDOFF_MS = 2400;

export interface Effective {
  state: BotState;
  line: string;
  updatedAt: number | null;
  stale: boolean;
}

type Spot = 'desk' | 'lounge' | 'handoff';

const handoffBusy = new Set<number>();

/**
 * Desk pose for a real status. working: typing (with small glances and sips). waiting: the
 * look-busy desk loop. error or stale: hands still on the desk. These only move joints and
 * never touch the tag, the status dot or the card (ambient motion, not status). Idle bots
 * are not at their desks at all; they take a break in the lounge, cafe or library.
 */
export function deskPose(e: Effective): 'type' | 'rest' | 'busy' {
  if (e.state === 'working' && !e.stale) return 'type';
  if (e.state === 'waiting' && !e.stale) return 'busy';
  return 'rest';
}

/** Drives one bot: where it should be for its state, walking there, and its pose. */
export class BotAgent {
  /** Called whenever something starts moving, so the render loop can wake up. */
  static wake: () => void = () => undefined;
  avatar: Avatar;
  eff: Effective = { state: 'idle', line: '', updatedAt: null, stale: false };
  private at: Seat;
  private spot: Spot = 'lounge';
  private path: P[] = [];
  private onArrive: (() => void) | null = null;
  private queued: (() => void) | null = null;
  private handoffIdx = -1;
  private timer: ReturnType<typeof setTimeout> | null = null;
  walking = false;
  readonly isLead: boolean;

  constructor(public member: TeamMember, world: THREE.Object3D) {
    this.avatar = new Avatar(member, world);
    this.isLead = !!member.lead;
    this.at = this.isLead ? MARCO_SEAT : claimBreakSpot(member.botId);
    this.place(this.at);
    if (this.isLead) {
      this.spot = 'desk';
      this.avatar.placeAccessory(MARCO_SEAT.deskItem!);
      this.avatar.setPose('rest', MARCO_SEAT);
    } else {
      this.avatar.setPose((this.at as BreakSpot).stand ? 'stand' : 'relax', this.at);
    }
  }

  get root() { return this.avatar.root; }

  /** Where the bot is taking its break, or null when it is at its desk or walking. */
  get breakArea(): string | null {
    if (this.isLead || this.walking || this.spot !== 'lounge') return null;
    return (this.at as BreakSpot).area ?? null;
  }

  private place(s: Seat) {
    this.avatar.root.position.set(s.pos.x, 0, s.pos.z);
    this.avatar.root.rotation.y = s.facing;
  }

  private deskSeat(): Seat { return SEATS.get(this.member.botId)!; }

  private seatPose(): void {
    const s = this.eff.state;
    if (this.spot === 'desk') {
      this.avatar.placeAccessory(this.at.deskItem ?? null);
      this.avatar.setPose(deskPose(this.eff), this.at);
    } else if (this.spot === 'lounge') {
      this.avatar.placeAccessory(null);
      this.avatar.setPose((this.at as BreakSpot).stand ? 'stand' : 'relax', this.at);
    } else {
      this.avatar.setPose('present', this.at);
    }
  }

  /** Apply a new effective status. instant=true snaps into place (first load). fresh=true plays a done handoff. */
  apply(next: Effective, opts: { instant?: boolean; fresh?: boolean } = {}) {
    const prev = this.eff;
    this.eff = next;
    if (prev.state !== next.state || prev.stale !== next.stale || prev.line !== next.line) BotAgent.wake();
    if (this.isLead) {
      this.avatar.setPose(deskPose(next), MARCO_SEAT);
      return;
    }
    // Real work keeps a bot at its desk; idle (or no status yet) means a break. Only a fresh
    // done sends a bot on a handoff and then on a break.
    const want: Spot = next.state === 'working' || next.state === 'waiting' || next.state === 'error'
      ? 'desk'
      : next.state === 'done' && opts.fresh && !opts.instant && prev.state !== 'done'
        ? 'handoff'
        : 'lounge';

    if (opts.instant) {
      this.cancel();
      this.spot = want === 'handoff' ? 'lounge' : want;
      if (this.spot === 'desk') releaseBreakSpot(this.member.botId);
      this.at = this.spot === 'desk' ? this.deskSeat() : claimBreakSpot(this.member.botId);
      this.place(this.at);
      this.seatPose();
      return;
    }
    const go = () => this.goTo(want);
    if (this.walking || this.spot === 'handoff') this.queued = go;
    else go();
  }

  private cancel() {
    this.path = [];
    this.onArrive = null;
    this.queued = null;
    this.walking = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.avatar.carryFolder(false);
    if (this.handoffIdx >= 0) handoffBusy.delete(this.handoffIdx);
    this.handoffIdx = -1;
  }

  private goTo(want: Spot) {
    if (want === this.spot && want !== 'handoff') {
      this.seatPose();
      return;
    }
    let target: Seat;
    // Leaving the break area frees the spot for someone else right away.
    if (want !== 'lounge') releaseBreakSpot(this.member.botId);
    if (want === 'desk') target = this.deskSeat();
    else if (want === 'lounge') target = claimBreakSpot(this.member.botId);
    else {
      let idx = [0, 1, 2].find((i) => !handoffBusy.has(i));
      if (idx === undefined) idx = Math.floor(Math.random() * 3);
      handoffBusy.add(idx);
      this.handoffIdx = idx;
      target = HANDOFF_SPOTS[idx];
      this.avatar.placeAccessory(null);
      this.avatar.carryFolder(true);
    }
    this.path = pathBetween(this.at, target);
    this.walking = true;
    this.avatar.placeAccessory(null);
    this.avatar.setPose('walk');
    this.onArrive = () => {
      this.at = target;
      this.spot = want;
      this.walking = false;
      this.place(target);
      if (want === 'handoff') {
        this.avatar.setPose('present', target);
        this.timer = setTimeout(() => {
          BotAgent.wake();
          this.avatar.carryFolder(false);
          handoffBusy.delete(this.handoffIdx);
          this.handoffIdx = -1;
          this.timer = null;
          const q = this.queued;
          this.queued = null;
          this.spot = 'handoff';
          if (q) q();
          else this.goTo('lounge');
        }, HANDOFF_MS);
        return;
      }
      this.seatPose();
      const q = this.queued;
      this.queued = null;
      if (q) q();
    };
  }

  /** Advance one step. Returns true while the bot is walking (needs smooth frames). */
  update(dt: number): boolean {
    if (this.walking && this.path.length) {
      const pos = this.avatar.root.position;
      let budget = SPEED * dt;
      while (budget > 0 && this.path.length) {
        const tgt = this.path[0];
        const dx = tgt.x - pos.x, dz = tgt.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d <= budget) {
          pos.x = tgt.x; pos.z = tgt.z;
          budget -= d;
          this.path.shift();
        } else {
          pos.x += (dx / d) * budget;
          pos.z += (dz / d) * budget;
          budget = 0;
          const yaw = Math.atan2(dx, dz);
          let diff = yaw - this.avatar.root.rotation.y;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          this.avatar.root.rotation.y += diff * Math.min(1, TURN * dt);
        }
      }
      if (!this.path.length && this.onArrive) {
        const f = this.onArrive;
        this.onArrive = null;
        f();
      }
    }
    this.avatar.update(dt);
    return this.walking;
  }
}
