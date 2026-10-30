// Clock helpers for Marco's time zone. Shared by the worker and the browser.
import { TIME_ZONE } from './team';

interface Parts { y: number; m: number; d: number; h: number; mi: number; s: number }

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
  const p = parts(at);
  return p.h + p.mi / 60;
}

/** Epoch ms of the most recent midnight in ET. */
export function etMidnight(at = Date.now()): number {
  const p = parts(at);
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(at / 1000) * 1000;
  return Date.UTC(p.y, p.m - 1, p.d) - offset;
}
