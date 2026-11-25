// 2.0 dashboard charts. Hand-rolled SVG, no chart library: every bar is a tiny inline <svg>
// inside an HTML row, so labels stay crisp text at any width and screen readers get real
// words. Pure string builders (no DOM), tested in node.
//
// Accessibility: every chart is a <figure> with a heading and a one-line description, the
// bars carry the value as text next to them, series differ by pattern as well as colour
// (solid, stripes, dots: defined once in dashboard.html, #pat-*), and a "Show the numbers"
// toggle (<details>) holds the same data as a table.
// Honesty: unknown values are drawn as a hatched gap labelled "Unknown", never as 0. The
// revenue chart is progress toward a stretch target Marco set, never a forecast.
import { COMM_STATUSES, FUNNEL, statusText, PROSPECT_STATUSES, type Communication, type Goal, type Prospect, type Scorecard } from '../dashboard-model';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const day = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(Date.UTC(y, m - 1, dd));
};

export type Series = 'a' | 'b' | 'c' | 'd' | 'e';
/** One bar: width in percent of the track, or null for unknown (a hatched gap). */
export function bar(pct: number | null, series: Series = 'a', label = ''): string {
  if (pct === null) return `<svg class="cbar" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="c-unknown" x="0" y="0" width="100" height="12" rx="2" fill="url(#pat-unknown)"/></svg>`;
  const w = Math.max(0, Math.min(100, pct));
  return `<svg class="cbar" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true" focusable="false"${label ? ` data-label="${esc(label)}"` : ''}><rect class="c-track" x="0" y="0" width="100" height="12" rx="2"/>${w > 0 ? `<rect class="c-s${series}" x="0" y="0" width="${w.toFixed(2)}" height="12" rx="2" fill="url(#pat-${series})"/>` : ''}</svg>`;
}

function figure(id: string, title: string, desc: string, body: string, table: { head: string[]; rows: string[][] } | null, aside = ''): string {
  const tbl = table
    ? `<details class="chart-data"><summary>Show the numbers</summary><div class="table-scroll"><table class="data"><caption class="sr-only">${esc(title)}</caption><thead><tr>${table.head.map((h, i) => `<th scope="col"${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${table.rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td class="num">${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div></details>`
    : '';
  return `<figure class="chart card card-pad" aria-labelledby="${id}-t" aria-describedby="${id}-d"><figcaption><div class="chart-head"><h3 id="${id}-t">${esc(title)}</h3>${aside}</div><p id="${id}-d" class="note">${esc(desc)}</p></figcaption>${body}${tbl}</figure>`;
}
const legend = (items: [Series, string][]) => `<ul class="legend" aria-hidden="true">${items.map(([s, l]) => `<li><svg class="swatch" viewBox="0 0 12 12"><rect class="c-s${s}" width="12" height="12" rx="2" fill="url(#pat-${s})"/></svg>${esc(l)}</li>`).join('')}</ul>`;
const val = (n: number | null) => (n === null ? 'Unknown' : String(n));

// ---------- funnel by stage, week and running total ----------
export function funnelChart(c: Scorecard | null): string {
  if (!c) return figure('ch-funnel', 'Funnel by stage', 'Appears after the first weekly scorecard is synced.', emptyChart('No scorecard synced yet'), null);
  const stages = FUNNEL.filter((f) => f.key !== 'revenue');
  const max = Math.max(1, ...stages.flatMap((f) => [c.funnel[f.key].week ?? 0, c.funnel[f.key].total ?? 0]));
  const rows = stages.map((f) => {
    const v = c.funnel[f.key];
    const one = (n: number | null, s: Series, l: string) => `<div class="crow-bar">${bar(n === null ? null : (n / max) * 100, s)}<span class="cval${n === null ? ' unk' : ''}"><span class="sr-only">${l}: </span>${val(n)}</span></div>`;
    return `<li class="crow"><span class="clabel">${esc(f.label)}</span><div class="cbars">${one(v.week, 'a', 'This week')}${one(v.total, 'b', 'Total')}</div></li>`;
  }).join('');
  return figure('ch-funnel', 'Funnel by stage', `Week of ${day(c.week)}. Solid is this week, striped is the running total. Hatched means the scorecard says unknown.`,
    `${legend([['a', 'This week'], ['b', 'Total']])}<ul class="cchart">${rows}</ul>`,
    { head: ['Stage', 'This week', 'Total'], rows: stages.map((f) => [f.label, val(c.funnel[f.key].week), val(c.funnel[f.key].total)]) });
}

// ---------- revenue collected vs the stretch target ----------
/** 2.1: `logged` is true when the total counts Paid taps (from the week Marco started logging them). */
export function revenueChart(collected: number | null, goal: Goal, week: string | null, editable = false, logged = false): string {
  const edit = editable ? `<button type="button" class="btn btn-sm" data-goal-edit>Edit goal</button>` : '';
  const pct = collected === null ? null : Math.min(100, (collected / goal.amount) * 100);
  const head = collected === null
    ? `<p class="big unk">Unknown</p><p class="note">${week ? 'The latest scorecard does not record revenue collected.' : 'No scorecard synced yet.'}</p>`
    : `<p class="big">${money(collected)} <span class="of">of ${money(goal.amount)}</span></p><p class="note">${Math.round(pct!)}% of the stretch goal, collected so far${logged ? ', including what you logged as Paid' : week ? ` (scorecard, week of ${day(week)})` : ''}.</p>`;
  const track = `<div class="rev-track">${bar(pct, 'a')}</div><div class="rev-scale" aria-hidden="true"><span>$0</span><span>${money(goal.amount)} by ${day(goal.date)}</span></div>`;
  return figure('ch-rev', 'Revenue collected vs the stretch goal', `Stretch target, not a forecast: ${money(goal.amount)} by ${day(goal.date)}. ${logged ? 'A week you logged Paid in counts your taps; any other week counts the scorecard. Never both.' : 'Only money the scorecard says was collected counts.'}`,
    `${head}${track}`,
    { head: ['', 'Amount'], rows: [['Collected', collected === null ? 'Unknown' : money(collected)], ['Stretch goal', money(goal.amount)], ['Goal date', day(goal.date)]] }, edit);
}

// ---------- pipeline by stage ----------
export function pipelineChart(prospects: Prospect[]): string {
  if (!prospects.length) return figure('ch-pipe', 'Pipeline by stage', 'Prospects show up after the next sync.', emptyChart('No prospects synced yet'), null);
  const counts = PROSPECT_STATUSES.map((s) => [s, prospects.filter((p) => p.status === s).length] as const);
  const max = Math.max(1, ...counts.map(([, n]) => n));
  const rows = counts.map(([s, n]) => `<li class="crow"><span class="clabel">${esc(s)}</span><div class="crow-bar">${bar((n / max) * 100, 'c')}<span class="cval">${n}</span></div></li>`).join('');
  return figure('ch-pipe', 'Pipeline by stage', `${prospects.length} prospects, counted by their stage in the bot briefs.`, `<ul class="cchart">${rows}</ul>`,
    { head: ['Stage', 'Prospects'], rows: counts.map(([s, n]) => [statusText(s), String(n)]) });
}

// ---------- message status mix ----------
const MIX: Record<string, Series> = { 'Draft prepared': 'e', "Awaiting Marco's approval": 'b', Approved: 'c', Sent: 'a', 'Follow-up required': 'd' };
export function messageMixChart(comms: Communication[]): string {
  if (!comms.length) return figure('ch-mix', 'Message status mix', 'Client messages show up after the next sync.', emptyChart('No client messages synced yet'), null);
  const counts = COMM_STATUSES.map((s) => [s, comms.filter((c) => c.status === s).length] as const);
  let x = 0;
  const segs = counts.filter(([, n]) => n > 0).map(([s, n]) => {
    const w = (n / comms.length) * 100;
    const r = `<rect class="c-s${MIX[s]}" x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="16" fill="url(#pat-${MIX[s]})"/>`;
    x += w;
    return r;
  }).join('');
  const list = counts.map(([s, n]) => `<li><svg class="swatch" viewBox="0 0 12 12" aria-hidden="true"><rect class="c-s${MIX[s]}" width="12" height="12" rx="2" fill="url(#pat-${MIX[s]})"/></svg><span>${esc(statusText(s))}</span><span class="cval">${n}</span></li>`).join('');
  return figure('ch-mix', 'Message status mix', `${comms.length} messages. A draft is never counted as sent; only you send.`,
    `<svg class="cstack" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true" focusable="false">${segs}</svg><ul class="mix-list">${list}</ul>`,
    { head: ['Status', 'Messages'], rows: counts.map(([s, n]) => [statusText(s), String(n)]) });
}

// ---------- scorecard trend over weeks ----------
const TREND = [
  { key: 'prospects', label: 'Prospects found', s: 'a' },
  { key: 'sent', label: 'Outreach sent', s: 'b' },
  { key: 'proposals', label: 'Proposals', s: 'c' },
  { key: 'clients', label: 'Clients', s: 'd' },
] as const;
export function trendChart(cards: Scorecard[]): string {
  const weeks = [...cards].sort((a, b) => a.week.localeCompare(b.week)).slice(-8);
  if (weeks.length < 2) {
    return figure('ch-trend', 'Scorecard trend', 'Week by week, from the Monday scorecards.', emptyChart(weeks.length ? 'A trend needs two weeks. One scorecard is synced so far.' : 'No scorecard synced yet'), null);
  }
  const blocks = TREND.map((m) => {
    const vals = weeks.map((w) => w.funnel[m.key].week);
    const max = Math.max(1, ...vals.map((v) => v ?? 0));
    const cols = weeks.map((w, i) => {
      const v = vals[i];
      const h = v === null ? 0 : (v / max) * 40;
      const svg = v === null
        ? `<svg class="ccol" viewBox="0 0 10 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="c-unknown" x="0" y="0" width="10" height="40" fill="url(#pat-unknown)"/></svg>`
        : `<svg class="ccol" viewBox="0 0 10 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="c-track" x="0" y="0" width="10" height="40"/>${h > 0 ? `<rect class="c-s${m.s}" x="0" y="${(40 - h).toFixed(2)}" width="10" height="${h.toFixed(2)}" fill="url(#pat-${m.s})"/>` : ''}</svg>`;
      return `<li>${svg}<span class="cval${v === null ? ' unk' : ''}">${v === null ? '?' : v}</span><span class="cwk">${esc(day(w.week).replace(/, \d{4}$/, ''))}</span></li>`;
    }).join('');
    return `<div class="trend-row"><p class="clabel">${esc(m.label)}</p><ol class="ccols" aria-hidden="true">${cols}</ol></div>`;
  }).join('');
  return figure('ch-trend', 'Scorecard trend', `The last ${weeks.length} weeks, counted per week. A question mark means that week's scorecard says unknown.`, blocks,
    { head: ['Week', ...TREND.map((m) => m.label)], rows: weeks.map((w) => [day(w.week), ...TREND.map((m) => val(w.funnel[m.key].week))]) });
}

function emptyChart(msg: string): string {
  return `<div class="empty chart-empty"><p class="empty-title">${esc(msg)}</p></div>`;
}
