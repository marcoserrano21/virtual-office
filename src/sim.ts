// In-browser "busy workday" for demos. Never talks to the API or the Durable Object.
// Scenery bots move here too. That motion is fake: it never becomes a status, a count, or a push.
import { TEAM, isActiveBot, byKey, type BotState, type TeamMember } from './team';
import type { Effective } from './scene/agents';
import type { With } from './with';

const LINES: Record<string, string[]> = {
  'Corner Office': ['Reviewing handoffs'],
  Leadership: ['Sketching the big picture', 'Lining up next quarter themes'],
  Finance: ['Reconciling receipts', 'Checking a pricing sheet'],
  Operations: ['Running the morning checklist', 'Clearing the ops queue'],
  Marketing: ['Drafting a post', 'Tightening a hook', 'Lining up replies', 'Polishing a headline'],
  Technology: ['Reviewing an architecture note', 'Checking free-tier limits'],
  Design: ['Nudging spacing on cards', 'Auditing a page', 'Timing a transition'],
  Analytics: ['Cleaning a spreadsheet', 'Charting a trend'],
  Compliance: ['Reading the fine print', 'Checking a policy'],
  'Strategic Intelligence': ['Mapping long-term options', 'Scouting what is next'],
  AI: ['Tuning a prompt', 'Interviewing a new bot'],
  Product: ['Sorting the backlog', 'Writing a one-page brief', 'Trimming scope for this week'],
  Clients: ['Prepping a client call', 'Following up on a proposal'],
  Engineering: ['Fixing a flaky test', 'Wiring up an endpoint', 'Building a quick demo'],
  Research: ['Digging through sources', 'Summarizing a thread'],
};

const WAIT_LINES = ['Needs a quick yes or no', 'Waiting on a decision', 'Ready for review'];
const ERR_LINES = ['Hit a snag, retrying', 'Login expired'];
const DONE_LINES = ['Wrapped up, handing off', 'Done, notes in the folder'];
const MEET_LINE = 'In a team sync';
const HANDOFF_LINES = ['Handing a draft up for review', 'Walking a plan over'];

/** Ticks between simulated meetings, and how long one lasts. */
const MEETING_EVERY = 40;
// long enough for someone in the far lounge to walk over and still sit down for a while
const MEETING_TICKS = 26;
// Keep a staged visitor stable long enough to cross the room (simulation only).
const HANDOFF_TICKS = 24;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Direct reports a simulated meeting may name. Active hosts stay inside the active roster. */
function reportsOf(managerKey: string, includeScenery: boolean): TeamMember[] {
  return TEAM.filter((o) => o.reportsTo === managerKey && !o.lead && (includeScenery || isActiveBot(o)));
}

export class Simulation {
  states = new Map<string, Effective>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private r = rng(20261029);
  private ticks = 0;
  private handoffs = new Map<string, number>();
  /** Everyone who paces the office. Marco stays put. Scenery is included, as motion only. */
  private cast = TEAM.filter((m) => !m.lead);
  /** Simulated meeting in progress: who is in it, and the tick it ends. */
  private meeting: { ids: string[]; until: number } | null = null;
  /** Hosts with at least two reports. Scenery hosts run a fake sync; they are not a route. */
  private managers = TEAM.filter((m) => !m.lead && reportsOf(m.key, true).length >= 2);

  constructor(private onChange: (botId: string, eff: Effective, fresh: boolean) => void) {}

  get running() { return this.timer !== null; }

  start(initial: Map<string, Effective>) {
    if (this.timer) return;
    this.states = new Map(initial);
    this.ticks = 0;
    this.handoffs.clear();
    this.step();
    this.timer = setInterval(() => this.step(), 1700);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private set(id: string, state: BotState, line: string, w: With | null = null) {
    const now = Date.now();
    const eff: Effective = { state, line, updatedAt: now, since: now, stale: false, with: w };
    this.states.set(id, eff);
    this.onChange(id, eff, true);
  }

  private pick<T>(a: T[]): T { return a[Math.floor(this.r() * a.length)]; }

  /** Manager's bot id from reportsTo ('marco' for Marco), or null. */
  private managerOf(m: TeamMember): string | null {
    if (!m.reportsTo) return null;
    return byKey(m.reportsTo)?.botId ?? null;
  }

  /**
   * Start a simulated meeting: a manager and up to three direct reports, all working and
   * naming each other, exactly as real bots would with status.sh's with argument.
   */
  meet(managerKey?: string) {
    if (!this.timer) return;
    const mgr = managerKey ? this.managers.find(m => m.key === managerKey) : this.pick(this.managers);
    if (!mgr) return;
    this.endMeeting();
    const reports = reportsOf(mgr.key, !!mgr.scenery).slice(0, 3);
    if (!reports.length) return;
    const ids = [mgr.botId, ...reports.map((o) => o.botId)];
    for (const id of ids) this.set(id, 'working', MEET_LINE, { mode: 'meeting', ids: ids.filter((x) => x !== id) });
    this.meeting = { ids, until: this.ticks + MEETING_TICKS };
  }

  private endMeeting() {
    if (!this.meeting) return;
    const ids = this.meeting.ids;
    this.meeting = null;
    for (const id of ids) {
      const m = TEAM.find((x) => x.botId === id)!;
      this.set(id, 'working', this.pick(LINES[m.department] ?? LINES.Product));
    }
  }

  /** A simulated handoff: the bot goes to its manager's desk with a folder while the status holds. */
  handoff(botKey?: string, state: 'waiting' | 'done' = 'waiting') {
    if (!this.timer) return;
    const eligible = this.cast.filter((m) => this.managerOf(m) && !this.meeting?.ids.includes(m.botId));
    const pool = eligible.filter(m => !this.handoffs.has(m.botId));
    const m = botKey ? eligible.find(m => m.key === botKey) : this.pick(pool);
    if (!m) return;
    const mgr = this.managerOf(m);
    if (!mgr) return;
    this.handoffs.set(m.botId, this.ticks + HANDOFF_TICKS);
    this.set(m.botId, state, state === 'done' ? DONE_LINES[0] : this.pick(HANDOFF_LINES), { mode: 'handoff', ids: [mgr] });
  }

  private step() {
    this.ticks++;
    for (const [id, until] of this.handoffs) if (this.ticks >= until) this.handoffs.delete(id);
    // Morning rush: the first tick sends the whole cast to a desk. Later ticks keep everyone in the mix.
    const moves = this.ticks <= 4 ? 4 : 1 + Math.floor(this.r() * 2);
    if (this.meeting && this.ticks >= this.meeting.until) this.endMeeting();
    else if (!this.meeting && this.ticks >= 6 && this.ticks % MEETING_EVERY === 6) this.meet();
    if (this.ticks > 4 && this.ticks % 7 === 3) this.handoff(undefined, this.r() < 0.5 ? 'waiting' : 'done');
    if (this.ticks === 1) {
      for (const m of this.cast) {
        if (this.meeting?.ids.includes(m.botId) || this.handoffs.has(m.botId)) continue;
        if ((this.states.get(m.botId)?.state ?? 'idle') !== 'working') {
          this.set(m.botId, 'working', this.pick(LINES[m.department] ?? LINES.Product));
        }
      }
    }
    for (let i = 0; i < moves; i++) {
      const m = this.pick(this.cast);
      if (this.meeting?.ids.includes(m.botId) || this.handoffs.has(m.botId)) continue;
      const cur = this.states.get(m.botId)?.state ?? 'idle';
      const roll = this.r();
      const work = this.pick(LINES[m.department] ?? LINES.Product);
      if (this.ticks <= 4) {
        if (cur !== 'working') this.set(m.botId, 'working', work);
        continue;
      }
      switch (cur) {
        case 'idle':
          if (roll < 0.8) this.set(m.botId, 'working', work);
          break;
        case 'working':
          if (roll < 0.35) this.set(m.botId, 'done', this.pick(DONE_LINES));
          else if (roll < 0.6) this.set(m.botId, 'waiting', this.pick(WAIT_LINES));
          else if (roll < 0.66) this.set(m.botId, 'error', this.pick(ERR_LINES));
          else this.set(m.botId, 'working', work);
          break;
        case 'waiting':
        case 'error':
          this.set(m.botId, 'working', work);
          break;
        case 'done':
          this.set(m.botId, roll < 0.5 ? 'idle' : 'working', roll < 0.5 ? '' : work);
          break;
      }
    }
  }
}
