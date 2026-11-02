// The optional `with` field on a status push (1.5.0): who a bot is working with.
//
//   meeting:<id>[,<id>...]   in a meeting with these bots (the default when no prefix)
//   handoff:<id>             handing work to this bot, usually its manager
//   blockedOn:<id>           (Phase 1) blocked on this one bot. Only with state blocked,
//                            never self and never Marco (waiting on Marco is "waiting")
//
// Ids are bot ids from the roster. No free text is ever accepted or stored: the field is
// parsed down to a mode and a list of known ids, and anything else is rejected.
// Shared by the Worker (validation) and the browser (who walks where). Pure: no imports,
// so the unit tests can run it straight from node.

export type WithMode = 'meeting' | 'handoff' | 'blocked';
export interface With { mode: WithMode; ids: string[] }

/** Longest raw value accepted, before parsing. */
export const WITH_MAX_LEN = 300;
/** Most other bots one meeting can name (the meeting table has six chairs). */
export const WITH_MAX_IDS = 5;

export interface Roster {
  /** every bot id that may be named */
  ids: ReadonlySet<string>;
  /** bot id to its manager's bot id (null when the profile does not say) */
  managerOf: ReadonlyMap<string, string | null>;
  /** humans (Marco). A bot can't be blocked on them; that is the waiting state. */
  leads?: ReadonlySet<string>;
}

export type WithResult = { ok: true; value: With | null } | { ok: false; error: string };

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Parse and validate a raw `with` value for the bot `self`.
 * Empty, null or missing means "nobody" (value null). Self is dropped, duplicates are
 * folded. A handoff names exactly one bot from the sender's own reporting chain (or any
 * manager when the sender's profile names no manager).
 */
export function parseWith(raw: unknown, self: string, roster: Roster): WithResult {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: 'with must be a string like "meeting:<botId>,<botId>" or "handoff:<botId>"' };
  if (raw.length > WITH_MAX_LEN) return { ok: false, error: `with is too long (max ${WITH_MAX_LEN} characters)` };
  let s = raw.trim().toLowerCase();
  if (!s) return { ok: true, value: null };
  let mode: WithMode = 'meeting';
  const m = /^(meeting|handoff|blockedon):/.exec(s);
  if (m) { mode = m[1] === 'blockedon' ? 'blocked' : (m[1] as WithMode); s = s.slice(m[0].length); }
  else if (/^[a-z]+:/.test(s)) return { ok: false, error: 'with mode must be meeting, handoff or blockedOn' };
  const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { ok: false, error: 'with names no bots' };
  const ids: string[] = [];
  for (const p of parts) {
    if (!ID.test(p) || !roster.ids.has(p)) return { ok: false, error: 'with names an unknown botId' };
    if (p === self || ids.includes(p)) continue;
    ids.push(p);
  }
  if (!ids.length) return { ok: false, error: 'with only names the sender' };
  if (mode === 'meeting' && ids.length > WITH_MAX_IDS) return { ok: false, error: `a meeting can name at most ${WITH_MAX_IDS} other bots` };
  if (mode === 'handoff') {
    if (ids.length !== 1) return { ok: false, error: 'a handoff names exactly one bot' };
    if (!canHandOff(self, ids[0], roster)) return { ok: false, error: 'a handoff goes to a manager in the sender\'s reporting chain' };
  }
  if (mode === 'blocked') {
    if (ids.length !== 1) return { ok: false, error: 'blockedOn names exactly one bot' };
    if (roster.leads?.has(ids[0])) return { ok: false, error: 'blocked on Marco is the waiting state, send state waiting instead' };
  }
  return { ok: true, value: { mode, ids } };
}

/** The bot's managers, nearest first, from the org chart. */
export function chainOf(self: string, roster: Roster): string[] {
  const out: string[] = [];
  let cur = roster.managerOf.get(self) ?? null;
  while (cur && !out.includes(cur) && out.length < 12) { out.push(cur); cur = roster.managerOf.get(cur) ?? null; }
  return out;
}

export function canHandOff(self: string, to: string, roster: Roster): boolean {
  if (to === self || !roster.ids.has(to)) return false;
  const chain = chainOf(self, roster);
  if (chain.length) return chain.includes(to);
  // no manager on record: any bot that manages someone
  for (const mgr of roster.managerOf.values()) if (mgr === to) return true;
  return false;
}

/** Back to the wire format, for display and the API echo. */
/**
 * Phase 1: state and `with` must agree. blockedOn only goes with state blocked, and state
 * blocked needs blockedOn, so the office can always say who a bot is stuck on.
 * Returns an error message, or null when the pair is fine.
 */
export function withStateError(state: string, w: With | null): string | null {
  if (w?.mode === 'blocked' && state !== 'blocked') return 'blockedOn only goes with state blocked';
  if (state === 'blocked' && w?.mode !== 'blocked') return 'state blocked needs with "blockedOn:<botId>" naming who you are stuck on';
  return null;
}

export function formatWith(w: With | null): string {
  return w ? `${w.mode === 'blocked' ? 'blockedOn' : w.mode}:${w.ids.join(',')}` : '';
}

// ---------- who goes where ----------

export interface Presence {
  state: string;
  stale: boolean;
  with?: With | null;
}

export type Gathering =
  | { kind: 'meeting'; seat: number }
  | { kind: 'visit'; host: string; slot: number };

/** Chairs at the meeting table. */
export const MEETING_SEATS = 6;
/** Visitors that can stand at one desk at a time. */
export const VISIT_SLOTS = 3;

/**
 * Decide, from the statuses bots actually pushed, who sits at the meeting table and who
 * stands at a manager's desk. Pure and deterministic (sorted by bot id within each
 * group), so every viewer sees the same picture.
 *
 * Meeting: two or more bots that are working (not stale), each naming the other in a
 * meeting. Mutual links join into one group; the biggest group gets the table first,
 * and the table seats six, so anyone past that stays at their own desk.
 * Visit: a working or waiting bot (not stale) with a handoff stands at that bot's desk.
 * A done bot with a handoff is a short walk, handled by the agent, not here.
 */
export function planGatherings(bots: ReadonlyMap<string, Presence>, order: readonly string[]): Map<string, Gathering> {
  const out = new Map<string, Gathering>();
  const active = (id: string, states: string[]) => {
    const b = bots.get(id);
    return !!b && !b.stale && states.includes(b.state);
  };
  const names = (a: string, b: string) => {
    const w = bots.get(a)?.with;
    return !!w && w.mode === 'meeting' && w.ids.includes(b);
  };
  // meetings: connected groups of mutual links among working bots
  const inMeeting = order.filter((id) => active(id, ['working']) && bots.get(id)?.with?.mode === 'meeting');
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const id of inMeeting) {
    if (seen.has(id)) continue;
    const g: string[] = [];
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const a = stack.pop()!;
      g.push(a);
      for (const b of inMeeting) if (!seen.has(b) && names(a, b) && names(b, a)) { seen.add(b); stack.push(b); }
    }
    if (g.length >= 2) groups.push(g.sort());
  }
  groups.sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
  let seat = 0;
  for (const g of groups) {
    if (seat + g.length > MEETING_SEATS) continue; // a whole group sits together, or not at all
    for (const id of g) out.set(id, { kind: 'meeting', seat: seat++ });
  }
  // visits
  const slots = new Map<string, number>();
  for (const id of order) {
    if (out.has(id) || !active(id, ['working', 'waiting'])) continue;
    const w = bots.get(id)?.with;
    if (!w || w.mode !== 'handoff' || !w.ids.length) continue;
    const host = w.ids[0];
    const n = slots.get(host) ?? 0;
    if (n >= VISIT_SLOTS || out.get(host)?.kind === 'meeting') continue;
    slots.set(host, n + 1);
    out.set(id, { kind: 'visit', host, slot: n });
  }
  return out;
}
