// In-browser "busy workday" for demos. Never talks to the API or the Durable Object.
import { TEAM, type BotState } from './team';
import type { Effective } from './scene/agents';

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
  Strategy: ['Mapping long-term options', 'Scouting what is next'],
  AI: ['Tuning a prompt', 'Interviewing a new bot'],
  Product: ['Sorting the backlog', 'Writing a one-page brief', 'Trimming scope for this week'],
  Clients: ['Prepping a client call', 'Following up on a proposal'],
  Engineering: ['Fixing a flaky test', 'Wiring up an endpoint', 'Building a quick demo'],
  Research: ['Digging through sources', 'Summarizing a thread'],
};

const WAIT_LINES = ['Needs a quick yes or no', 'Waiting on a decision', 'Ready for review'];
const ERR_LINES = ['Hit a snag, retrying', 'Login expired'];
const DONE_LINES = ['Wrapped up, handing off', 'Done, notes in the folder'];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class Simulation {
  states = new Map<string, Effective>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private r = rng(20261029);
  private ticks = 0;
  private bots = TEAM.filter((m) => !m.lead);

  constructor(private onChange: (botId: string, eff: Effective, fresh: boolean) => void) {}

  get running() { return this.timer !== null; }

  start(initial: Map<string, Effective>) {
    if (this.timer) return;
    this.states = new Map(initial);
    this.ticks = 0;
    this.step();
    this.timer = setInterval(() => this.step(), 1700);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private set(id: string, state: BotState, line: string) {
    const eff: Effective = { state, line, updatedAt: Date.now(), stale: false };
    this.states.set(id, eff);
    this.onChange(id, eff, true);
  }

  private pick<T>(a: T[]): T { return a[Math.floor(this.r() * a.length)]; }

  private step() {
    this.ticks++;
    // Morning rush: get most of the team to their desks fast.
    const moves = this.ticks <= 4 ? 4 : 1 + Math.floor(this.r() * 2);
    for (let i = 0; i < moves; i++) {
      const m = this.pick(this.bots);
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
