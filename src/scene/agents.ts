import type * as THREE from 'three';
import type { BotState, TeamMember } from '../team';
import { Avatar } from './bot';
import type { With, Gathering } from '../with';
import { SEATS, MARCO_SEAT, MEETING_SEATS, visitSpot, handoffSpot, claimBreakSpot, claimOtherBreakSpot, releaseBreakSpot, hasHomeSpot, openFloorAt, pathBetween, AISLE_A, AISLE_B, type Seat, type BreakSpot, type P } from './layout';
import { crowdBody, roomOnSegment, steer, type CrowdBody } from './crowd';
import type { Pose } from './bot';

const SPEED = 1.7;
const TURN = 10;
const HANDOFF_MS = 2400;
/** How fast a sidestep eases in or out (per second). Gentle enough to read as a drift, not a hop. */
const SIDE_EASE = 5;
/** Most visitors or handoffs that can queue at one desk; past this a slot is reused. */
const MAX_SLOTS = 9;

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
  /** 1.8.0: personal space. Read and written by steer() in crowd.ts once per frame. */
  readonly body: CrowdBody;
  /** Where the walk is along its path. The body is drawn here plus a small sidestep. */
  private rail: P = { x: 0, z: 0 };
  private segFrom: P = { x: 0, z: 0 };
  /** Waypoints passed on the current walk (for a mid-walk reroute). */
  private walked: P[] = [];
  /** Current sidestep in world x/z, eased toward the crowd's target so it never jumps. */
  private ox = 0;
  private oz = 0;
  /**
   * 1.8.0, scenery only: a scenery bot with no status may sit at its own desk as part of
   * the room (a quiet desk loop, laptop dim), instead of on a break. Scenery can't push a
   * status, so this is decor, never a status. Active bots only sit at a desk for real work.
   */
  deskIdle = false;
  /** 3.5.0: Marco is driven by the player (marco-control.ts); status pushes never move him. */
  playerControlled = false;
  /** 3.5.0: stride speed factor for the player walk, so feet match ground speed. */
  playerSpeed = 0;
  /** 3.5.0: held in conversation with Marco; a walk pauses, then resumes. */
  talking = false;
  private talkRestore: { rot: number } | null = null;
  private static ranks = 0;
  private static sceneryN = 0;

  constructor(public member: TeamMember, world: THREE.Object3D) {
    this.avatar = new Avatar(member, world);
    this.isLead = !!member.lead;
    this.body = crowdBody(BotAgent.ranks++);
    // Every other scenery bot starts at its desk, so the floor reads as a workplace.
    if (member.scenery) this.deskIdle = BotAgent.sceneryN++ % 2 === 0;
    this.at = this.isLead ? MARCO_SEAT : claimBreakSpot(member.botId);
    this.place(this.at);
    if (this.isLead) {
      this.spot = 'desk';
      this.avatar.placeAccessory(MARCO_SEAT.deskItem!);
      this.avatar.setPose('rest', MARCO_SEAT);
    } else {
      this.avatar.setPose(this.breakPose(), this.at);
    }
  }

  /**
   * 1.8.0: after the first placement, hand out break spots again, only to the bots that are
   * really on a break. Every bot claims a spot when it is built, before any status is known,
   * so without this the spots of bots who went to their desks stay out of the rotation and
   * the library (last in the order) never gets anyone.
   */
  static respreadBreaks(agents: BotAgent[]): void {
    const onBreak = agents.filter((a) => !a.isLead && !a.walking && a.spot === 'lounge' && !hasHomeSpot(a.member.botId));
    for (const a of onBreak) releaseBreakSpot(a.member.botId);
    for (const a of onBreak) {
      a.at = claimBreakSpot(a.member.botId);
      a.key = 'lounge';
      a.place(a.at);
      a.seatPose();
    }
  }

  /**
   * 1.8.0: advance every bot by dt. The walk and the crowd rules run in fixed slices of at
   * most 1/60 s (up to 8 per frame), so a phone at 20 fps keeps the same personal space as
   * a desktop at 60; the stride animation still runs once per frame. Returns true while
   * anyone walks.
   */
  static stepAll(agents: readonly BotAgent[], crowd: readonly CrowdBody[], dt: number): boolean {
    const n = Math.min(8, Math.max(1, Math.ceil(dt * 60 - 1e-6)));
    const h = dt / n;
    let walking = false;
    for (let k = 0; k < n; k++) {
      let any = false;
      for (const a of agents) if (a.walking) { any = true; break; }
      if (any && h > 0) steer(crowd, h);
      walking = false;
      const last = k === n - 1;
      for (const a of agents) if (a.update(h, last ? dt : 0)) walking = true;
    }
    return walking;
  }

  /** The pose for the break spot the bot is on: Yor greets at the front desk, others stand or relax. */
  private breakPose(): Pose {
    const b = this.at as BreakSpot;
    return b.area === 'Reception' ? 'greet' : b.stand ? 'stand' : 'relax';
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
    this.rail.x = s.pos.x; this.rail.z = s.pos.z;
    this.ox = 0; this.oz = 0;
    const b = this.body;
    b.x = s.pos.x; b.z = s.pos.z; b.walking = false; b.hx = 0; b.hz = 0; b.speed = 1; b.side = 0; b.off = 0; b.wait = 0; b.pass = 0;
  }

  private deskSeat(): Seat { return SEATS.get(this.member.botId)!; }

  private seatPose(): void {
    const s = this.eff.state;
    if (this.spot === 'desk') {
      this.avatar.placeAccessory(this.at.deskItem ?? null);
      // Scenery at its desk with no status: the quiet look-busy loop (it holds still with Reduce motion).
      this.avatar.setPose(this.sceneryAtDesk ? 'busy' : deskPose(this.eff), this.at);
    } else if (this.spot === 'lounge') {
      this.avatar.placeAccessory(null);
      this.avatar.setPose(this.breakPose(), this.at);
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

  /** True for a scenery bot sitting at its desk as decor (no status). */
  get sceneryAtDesk(): boolean { return !!this.member.scenery && this.spot === 'desk' && this.eff.state === 'idle'; }

  /**
   * Claim a free slot at a host's desk (or Marco's), for a visit or a done handoff.
   * 1.8.0: when the three places are taken, the next visitor queues a row back
   * (visitSpot / handoffSpot) instead of a random slot on top of someone else.
   */
  private claimSlot(host: string, prefer = -1): number {
    let idx = prefer >= 0 && !handoffBusy.has(`${host}:${prefer}`) ? prefer : -1;
    for (let i = 0; idx < 0 && i < MAX_SLOTS; i++) if (!handoffBusy.has(`${host}:${i}`)) idx = i;
    if (idx < 0) idx = (prefer >= 0 ? prefer : 0) % MAX_SLOTS;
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
      const seat = (host === 'marco' ? handoffSpot(idx) : visitSpot(host, idx)) ?? handoffSpot(idx);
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
      if (!this.playerControlled) this.avatar.setPose(deskPose(next), MARCO_SEAT);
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
        // 1.8.0: a scenery bot with no status may sit at its desk as decor (see deskIdle)
        : this.member.scenery && this.deskIdle && next.state === 'idle' ? 'desk' : 'lounge';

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
    // 1.8.0: a new meeting or visit turns a walk around right away (via the nearest aisle)
    // instead of finishing the old walk first, so a handoff never waits on a cross-office trip.
    if (this.walking && !this.timer && (want === 'meeting' || want === 'visit') && this.rerouteStart()) go();
    else if (this.walking || this.spot === 'handoff') this.queued = go;
    else go();
  }

  private cancel() {
    this.path = [];
    this.onArrive = null;
    this.queued = null;
    this.walking = false;
    this.body.walking = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.avatar.carryFolder(false);
    this.releaseSlot();
  }

  private goTo(want: Spot) {
    if (!this.detour.length && want === this.spot && want !== 'handoff' && (want === 'desk' || want === 'lounge' || this.key === this.peekKey(want))) {
      this.seatPose();
      return;
    }
    // Leaving a visit spot or the break area frees it for someone else right away.
    if (this.spot === 'visit' || this.spot === 'handoff') this.releaseSlot();
    if (want !== 'lounge') releaseBreakSpot(this.member.botId);
    if (want === 'visit' && this.gather?.kind === 'visit') this.claimSlot(this.gather.host, this.gather.slot);
    this.walkTo(this.resolve(want));
  }

  /**
   * Mid-walk: stop the current walk where it is and make the next walk start from an aisle
   * point, along floor the bot has already walked or was about to walk. Already in the aisle:
   * from right here. Still leaving a room: on to the aisle first. Already heading into a
   * room: back out the way it came. Returns false when there is no walk to turn around.
   */
  private rerouteStart(): boolean {
    if (!this.walking || !this.path.length) return false;
    const aisle = (p: P) => (Math.abs(p.z - AISLE_A) < 1e-3 ? 'A' : Math.abs(p.z - AISLE_B) < 1e-3 ? 'B' : null);
    const here = { x: this.rail.x, z: this.rail.z };
    let lead: P[] = [];
    let pivot: P | null = null;
    const along = aisle(this.segFrom);
    if (along && aisle(this.path[0]) === along) pivot = here;
    else {
      let back = -1;
      for (let i = this.walked.length - 1; i >= 0; i--) if (aisle(this.walked[i])) { back = i; break; }
      if (back >= 0) {
        lead = this.walked.slice(back + 1).reverse();
        pivot = this.walked[back];
      } else {
        const fwd = this.path.findIndex((p) => aisle(p));
        if (fwd < 0) return false;
        lead = this.path.slice(0, fwd);
        pivot = this.path[fwd];
      }
    }
    // drop the old walk: its target slot (a handoff or visit place) goes back in the pool
    this.onArrive = null;
    this.queued = null;
    this.releaseSlot();
    this.detour = [...lead, pivot];
    this.at = { pos: { ...pivot }, facing: 0, seatH: 0, exit: [], aisle: aisle(pivot)! };
    return true;
  }
  /** Leg to walk before the planned path (set by rerouteStart, used once by walkTo). */
  private detour: P[] = [];

  /** Walk to a resolved target, then settle into its pose (or present a handoff and move on). */
  private walkTo(t: Target) {
    const target = t.seat;
    this.avatar.carryFolder(t.spot === 'handoff' || t.spot === 'visit');
    const lead = this.detour;
    this.detour = [];
    this.path = [...lead, ...pathBetween(this.at, target)].filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.z - a[i - 1].z) > 1e-3);
    this.walked = [];
    this.segFrom = { x: this.rail.x, z: this.rail.z };
    this.walking = true;
    this.body.walking = true;
    this.avatar.placeAccessory(null);
    this.avatar.setPose('walk');
    this.onArrive = () => {
      this.at = target;
      this.spot = t.spot;
      this.key = t.key;
      this.walking = false;
      this.place(target);
      this.body.walking = false;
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

  /**
   * 3.5.0: Marco walked up and started a conversation. The bot turns to face him and
   * greets (a seated bot turns in the chair and keeps its desk pose family via greet
   * only when standing; seated bots just turn). A walking bot pauses where it is.
   */
  reactToMarco(faceAngle: number): void {
    if (this.talking) return;
    this.talking = true;
    this.talkRestore = { rot: this.avatar.root.rotation.y };
    this.avatar.root.rotation.y = faceAngle;
    this.body.walking = false;
    if (this.walking || this.spot === 'visit' || this.spot === 'handoff' || (this.spot === 'lounge' && this.breakPose() !== 'relax')) this.avatar.setPose('greet');
  }

  /** 3.5.0: conversation over; back to the seat pose and heading, walks resume. */
  endReact(): void {
    if (!this.talking) return;
    this.talking = false;
    if (this.walking) {
      this.body.walking = true;
      this.avatar.setPose('walk');
    } else {
      if (this.talkRestore) this.avatar.root.rotation.y = this.talkRestore.rot;
      this.seatPose();
    }
    this.talkRestore = null;
  }

  /**
   * 1.8.0, ambient life: a bot with nothing going on strolls somewhere else. An idle bot on
   * a break moves to a free spot in another break area (lounge, cafe or library). A scenery
   * bot may also swap between its desk and a break. Only idle bots, never one with real
   * work, a gathering, a walk or a handoff in progress, and never Killua or Yor (their own
   * spots). It never touches the status, the tag text or the card. pick(n) returns a
   * number in [0, n). Returns true when a walk started.
   */
  stroll(pick: (n: number) => number): boolean {
    if (this.isLead || this.walking || this.timer || this.queued || this.gather) return false;
    if (this.eff.state !== 'idle' || hasHomeSpot(this.member.botId)) return false;
    if (this.member.scenery && pick(3) < 1) {
      this.deskIdle = this.spot !== 'desk';
      this.goTo(this.deskIdle ? 'desk' : 'lounge');
      return this.walking;
    }
    if (this.spot !== 'lounge') return false;
    const next = claimOtherBreakSpot(this.member.botId, pick);
    if (!next) return false;
    BotAgent.wake();
    this.walkTo({ spot: 'lounge', seat: next, key: 'lounge' });
    return true;
  }

  /** The key a gathering spot would have, without claiming anything. */
  private peekKey(want: Spot): string {
    if (want === 'meeting' && this.gather?.kind === 'meeting') return `meeting:${this.gather.seat}`;
    if (want === 'visit' && this.gather?.kind === 'visit') return `visit:${this.gather.host}:${this.gather.slot}`;
    return want;
  }

  /**
   * Advance one step. Returns true while the bot is walking (needs smooth frames).
   * 1.8.0: the walk follows its path on a "rail", at the speed the crowd allows
   * (body.speed), and the body is drawn on the rail plus an eased sidestep (body.side), so
   * walkers keep their distance and still end exactly on their seat.
   */
  update(dt: number, animDt = dt): boolean {
    const b = this.body;
    // 3.5.0: held in conversation with Marco; the walk waits, the greet loop plays.
    if (this.talking && !this.isLead) {
      if (animDt > 0) this.avatar.update(animDt);
      return true;
    }
    if (this.walking && this.path.length) {
      const pos = this.avatar.root.position;
      const rail = this.rail;
      let budget = SPEED * dt * b.speed;
      while (budget > 0 && this.path.length) {
        const tgt = this.path[0];
        const dx = tgt.x - rail.x, dz = tgt.z - rail.z;
        const d = Math.hypot(dx, dz);
        if (d <= budget) {
          rail.x = tgt.x; rail.z = tgt.z;
          budget -= d;
          this.segFrom = this.path.shift()!;
          this.walked.push(this.segFrom);
        } else {
          rail.x += (dx / d) * budget;
          rail.z += (dz / d) * budget;
          budget = 0;
        }
      }
      if (this.path.length) {
        const tgt = this.path[0];
        const dx = tgt.x - rail.x, dz = tgt.z - rail.z;
        const d = Math.hypot(dx, dz);
        if (d > 1e-6) {
          b.hx = dx / d; b.hz = dz / d;
          let diff = Math.atan2(dx, dz) - this.avatar.root.rotation.y;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          this.avatar.root.rotation.y += diff * Math.min(1, TURN * dt);
        }
        // the last stretch (into the seat) and every corner stay on the line
        b.room = this.path.length === 1 ? 0 : Math.max(roomOnSegment(Math.hypot(rail.x - this.segFrom.x, rail.z - this.segFrom.z), d), openFloorAt(rail.x, rail.z));
      } else b.room = 0;
      // ease the sidestep in world space (right of heading is (-hz, hx)), so corners never jump
      const k = Math.min(1, SIDE_EASE * dt);
      this.ox += (-b.hz * b.side - this.ox) * k;
      this.oz += (b.hx * b.side - this.oz) * k;
      pos.x = rail.x + this.ox;
      pos.z = rail.z + this.oz;
      b.x = pos.x; b.z = pos.z;
      b.off = -b.hz * this.ox + b.hx * this.oz;
      if (!this.path.length && this.onArrive) {
        const f = this.onArrive;
        this.onArrive = null;
        f();
      }
    }
    // the stride slows with the walk, so a bot waiting its turn doesn't moonwalk in place
    if (animDt > 0) this.avatar.update(this.isLead && this.playerControlled ? animDt * Math.max(0, this.playerSpeed) : this.walking ? animDt * Math.max(0.2, b.speed) : animDt);
    return this.walking;
  }
}

function gatherKey(g: Gathering | null): string {
  return !g ? '' : g.kind === 'meeting' ? `m${g.seat}` : `v${g.host}:${g.slot}`;
}
