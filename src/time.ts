// Clock helpers for Marco's time zone. Shared by the worker and the browser.
// The .ts extension lets node run this file straight from the unit tests (type stripping).
import { TIME_ZONE } from './team.ts';

interface Parts { y: number; m: number; d: number; h: number; mi: number; s: number }

// Phase 1.1: Intl throws a RangeError on an invalid Date, so every helper checks first and
// returns NaN instead of throwing. Callers compare against NaN and simply get false.
const okTime = (at: unknown): at is number => typeof at === 'number' && Number.isFinite(at) && Math.abs(at) <= 8.64e15;

function parts(at: number): Parts {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false,
  });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(at))) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second };
}

/** Hour of the day in ET as a fraction, 0 to 24. */
export function etHour(at = Date.now()): number {
  if (!okTime(at)) return NaN;
  const p = parts(at);
  return p.h + p.mi / 60;
}

/** How far ET wall time is ahead of UTC at this instant, in ms (negative, -4h or -5h). */
export function etOffsetAt(at: number): number {
  if (!okTime(at)) return NaN;
  const t = Math.floor(at / 1000) * 1000;
  const p = parts(t);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - t;
}

/**
 * Epoch ms of the most recent midnight in ET. Uses the offset in force AT that midnight,
 * not the one in force now, so DST days are right: on the fall-back Sunday "today" starts
 * at 12:00 am EDT (not 1 am), and on the spring-forward Sunday at 12:00 am EST (not 11 pm
 * the night before). US DST switches at 2 am, so midnight itself always exists once.
 */
export function etMidnight(at = Date.now()): number {
  if (!okTime(at)) return NaN; // bad input: no "today", never a throw
  const p = parts(at);
  const wall = Date.UTC(p.y, p.m - 1, p.d);
  // First guess with today's offset, then correct with the offset at the guessed instant.
  let mid = wall - etOffsetAt(at);
  for (let i = 0; i < 2; i++) {
    const next = wall - etOffsetAt(mid);
    if (next === mid) break;
    mid = next;
  }
  return mid;
}

/** "Mon, Nov 2, 3:12 PM ET", or just "3:12 PM ET" without the day. */
export function formatET(ms: number, withDay = true): string {
  if (!okTime(ms)) return 'time unknown';
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    weekday: withDay ? 'short' : undefined,
    month: withDay ? 'short' : undefined,
    day: withDay ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${f.format(new Date(ms))} ET`;
}
