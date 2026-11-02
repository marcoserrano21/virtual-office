import type * as THREE from 'three';
import type { BotState, TeamMember } from '../team';
import { Avatar } from './bot';
import type { With, Gathering } from '../with';
import { SEATS, MARCO_SEAT, HANDOFF_SPOTS, MEETING_SEATS, visitSpot, claimBreakSpot, releaseBreakSpot, pathBetween, type Seat, type BreakSpot, type P } from './layout';

const SPEED = 1.7;
const TURN = 10;
const HANDOFF_MS = 2400;

export interface Effective {
  state: BotState;
  line: string;
  updatedAt: number | null;
  stale: boolean;
  /** Phase 1: when the current state began (falls back to updatedAt) */
  since?: number | null;
  /** 1.5.0: who the bot named in its latest push. Expires with the status: every push replaces it. */
  with?: With | null;
}

/**
 * desk, lounge: as before. handoff: a short walk after a fresh done (Marco's desk, or the
 * named manager's). meeting: a chair at the meeting table. visit: standing at a manager's
 * desk while a working or waiting status with handoff holds.
 */
type Spot = 'desk' | 'lounge' | 'handoff' | 'meeting' | 'visit';
interface Target { spot: Spot; seat: Seat; key: string }

/** Handoff and visit spots in use, as "host:slot". */
const handoffBusy = new Set<string>();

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
  private handoffKey = '';
  private key = 'lounge';
  private gather: Gathering | null = null;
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

  /** True when the bot is sitting at its own desk (its laptop may light up). */
  get atDesk(): boolean { return !this.walking && this.spot === 'desk'; }
  /** The meeting seat or visit main.ts last planned for this bot. */
  get gatherPlan(): Gathering | null { return this.gather; }
  /** 'meeting', 'visit', 'handoff' or null, for tests and the card. */
  get gathering(): Spot | null { return this.walking || this.spot === 'desk' || this.spot === 'lounge' ? null : this.spot; }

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
    } else if (this.spot === 'meeting') {
      this.avatar.placeAccessory(null);
      this.avatar.carryFolder(false);
      this.avatar.setPose('rest', this.at);
    } else {
      this.avatar.placeAccessory(null);
      this.avatar.carryFolder(true);
      this.avatar.setPose('present', this.at);
    }
  }

  /** Claim a free slot at a host's desk (or Marco's), for a visit or a done handoff. */
  private claimSlot(host: string, prefer = -1): number {
    const n = host === 'marco' ? HANDOFF_SPOTS.length : 3;
    let idx = prefer >= 0 && !handoffBusy.has(`${host}:${prefer}`) ? prefer : [...Array(n).keys()].find((i) => !handoffBusy.has(`${host}:${i}`));
    if (idx === undefined) idx = Math.floor(Math.random() * n);
    handoffBusy.add(`${host}:${idx}`);
    this.handoffKey = `${host}:${idx}`;
    return idx;
  }

  private releaseSlot() {
    if (this.handoffKey) handoffBusy.delete(this.handoffKey);
    this.handoffKey = '';
  }

  /** Where a spot is, right now. Falls back to the desk when a gathering has no place. */
  private resolve(want: Spot): Target {
    if (want === 'meeting' && this.gather?.kind === 'meeting') {
      const seat = MEETING_SEATS[this.gather.seat];
      if (seat) return { spot: 'meeting', seat, key: `meeting:${this.gather.seat}` };
    }
    if (want === 'visit' && this.gather?.kind === 'visit') {
      const key = `visit:${this.gather.host}:${this.gather.slot}`;
      if (this.spot === 'visit' && this.key === key) return { spot: 'visit', seat: this.at, key };
      const seat = visitSpot(this.gather.host, this.gather.slot);
      if (seat) return { spot: 'visit', seat, key };
    }
    if (want === 'handoff') {
      const w = this.eff.with;
      const host = w?.mode === 'handoff' && w.ids[0] ? w.ids[0] : 'marco';
      const idx = this.claimSlot(host);
      const seat = (host === 'marco' ? HANDOFF_SPOTS[idx] : visitSpot(host, idx)) ?? HANDOFF_SPOTS[idx % HANDOFF_SPOTS.length];
      return { spot: 'handoff', seat, key: `handoff:${host}:${idx}` };
    }
    if (want === 'lounge') return { spot: 'lounge', seat: claimBreakSpot(this.member.botId), key: 'lounge' };
    return { spot: 'desk', seat: this.deskSeat(), key: 'desk' };
  }

  /** Apply a new effective status. instant=true snaps into place (first load). fresh=true plays a done handoff. */
  apply(next: Effective, opts: { instant?: boolean; fresh?: boolean; gather?: Gathering | null } = {}) {
    const prev = this.eff;
    this.eff = next;
    const prevGather = this.gather;
    if (opts.gather !== undefined) this.gather = opts.gather;
    if (prev.state !== next.state || prev.stale !== next.stale || prev.line !== next.line || gatherKey(prevGather) !== gatherKey(this.gather)) BotAgent.wake();
    if (this.isLead) {
      this.avatar.setPose(deskPose(next), MARCO_SEAT);
      return;
    }
    // Real work keeps a bot at its desk; idle (or no status yet) means a break. Only a fresh
    // done sends a bot on a handoff and then on a break.
    // Meetings and visits come from planGatherings (only real, fresh pushes; see src/with.ts).
    // Phase 1: a blocked bot stays at its desk too. It is mid-task, just stuck on a teammate.
    const atWork = next.state === 'working' || next.state === 'waiting' || next.state === 'blocked' || next.state === 'error';
    const want: Spot = atWork
      ? this.gather?.kind === 'meeting' ? 'meeting' : this.gather?.kind === 'visit' ? 'visit' : 'desk'
      : next.state === 'done' && opts.fresh && !opts.instant && prev.state !== 'done'
        ? 'handoff'
        : 'lounge';

    if (opts.instant) {
      this.cancel();
      const t = this.resolve(want === 'handoff' ? 'lounge' : want);
      if (t.spot !== 'lounge') releaseBreakSpot(this.member.botId);
      if (t.spot === 'visit') this.claimSlot(this.gather!.kind === 'visit' ? this.gather!.host : 'marco', this.gather!.kind === 'visit' ? this.gather!.slot : -1);
      this.spot = t.spot;
      this.key = t.key;
      this.at = t.seat;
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
    this.releaseSlot();
  }

  private goTo(want: Spot) {
    if (want === this.spot && want !== 'handoff' && (want === 'desk' || want === 'lounge' || this.key === this.peekKey(want))) {
      this.seatPose();
      return;
    }
    // Leaving a visit spot or the break area frees it for someone else right away.
    if (this.spot === 'visit' || this.spot === 'handoff') this.releaseSlot();
    if (want !== 'lounge') releaseBreakSpot(this.member.botId);
    if (want === 'visit' && this.gather?.kind === 'visit') this.claimSlot(this.gather.host, this.gather.slot);
    const t = this.resolve(want);
    const target = t.seat;
    this.avatar.carryFolder(t.spot === 'handoff' || t.spot === 'visit');
    this.path = pathBetween(this.at, target);
    this.walking = true;
    this.avatar.placeAccessory(null);
    this.avatar.setPose('walk');
    this.onArrive = () => {
      this.at = target;
      this.spot = t.spot;
      this.key = t.key;
      this.walking = false;
      this.place(target);
      if (t.spot === 'handoff') {
        this.avatar.setPose('present', target);
        this.timer = setTimeout(() => {
          BotAgent.wake();
          this.avatar.carryFolder(false);
          this.releaseSlot();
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

  /** The key a gathering spot would have, without claiming anything. */
  private peekKey(want: Spot): string {
    if (want === 'meeting' && this.gather?.kind === 'meeting') return `meeting:${this.gather.seat}`;
    if (want === 'visit' && this.gather?.kind === 'visit') return `visit:${this.gather.host}:${this.gather.slot}`;
    return want;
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

function gatherKey(g: Gathering | null): string {
  return !g ? '' : g.kind === 'meeting' ? `m${g.seat}` : `v${g.host}:${g.slot}`;
}
