// 2.2: the pipeline board, the prospects list, the sync items, the brief-check chip and the speed
// panel. Pure string builders like view.ts: every value goes through esc(), so no edited card
// text, file text or number can become markup (no stored XSS). node tests them.
import { BOARDS, columnOf, nameOf, statusOf, type Board, type BoardKind, type CardState } from '../board';
import { CONFIDENCE, PROSPECT_STATUSES, type DashboardResponse, type Prospect, type Project, type SyncItem } from '../dashboard-model';
import { VITALS_LIMITS, type Vital } from '../vitals';
import { isStale, GUARD_KINDS } from '../sync-guard';
import { badge, countBy, esc, filterChips, fmtDay, fmtMoney, fmtTime, itemHref, visible, PROJECT_TONE, PROSPECT_TONE, type Tone } from './view';
import { logButton, statusBadge } from './taps-view';

// read at call time: view.ts and this file import each other
const tone = (s: string): Tone => PROSPECT_TONE[s] ?? PROJECT_TONE[s] ?? 'plain';
export const stageChip = (s: string) => badge(s, tone(s));

/** "Brief checked" / "Unverified claim" / "Could not check": words plus tone, never colour alone. */
export function checkChip(p: Prospect): string {
  const c = p.check;
  if (!c) return '';
  return c.state === 'checked' ? badge('Brief checked', 'ok') : c.state === 'unverified' ? badge('Unverified claim', 'alert') : badge('Could not check', 'plain');
}
export function checkFact(p: Prospect): [string, string] {
  const c = p.check;
  if (!c) return ['Brief check', 'None in the brief'];
  const on = c.on ? ` on ${fmtDay(c.on)}` : '';
  return ['Brief check', c.state === 'checked' ? `Checked in a browser${on}: ${c.ctas ?? '?'} buttons, ${c.broken ?? '?'} broken` : c.state === 'unverified' ? 'The brief claims something is broken, with no browser check. Unverified.' : `The site could not be checked${on}. Nothing is known to be broken.`];
}
const conflictChip = (st?: CardState) => (st?.conflicts.length ? badge('Needs your call', 'warn') : '');
const menuBtn = (key: string, name: string) => `<button type="button" class="btn icon kmenu" data-card-menu="${esc(key)}" aria-haspopup="dialog" aria-label="Move, edit or delete ${esc(name)}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>`;

function card(kind: BoardKind, r: Prospect | Project, st?: CardState): string {
  const key = `${kind}:${r.id}`, name = nameOf(r);
  const meta = kind === 'prospect' ? [`Confidence: ${(r as Prospect).confidence ?? 'Not recorded'}`, (r as Prospect).area] : [(r as Project).client, (r as Project).value !== null ? fmtMoney((r as Project).value) : null];
  return `<li class="kcard" data-card="${esc(key)}"><a class="kcard-link" href="${esc(itemHref(key))}" data-item="${esc(key)}" draggable="false"><span class="kname">${esc(name)}</span></a><span class="kmeta">${meta.filter(Boolean).map(esc).join(' · ') || 'No details'}</span><span class="kchips">${stageChip(statusOf(r))}${conflictChip(st)}${kind === 'prospect' ? checkChip(r as Prospect) : ''}${r.test ? '<span class="badge test">Test</span>' : ''}</span>${menuBtn(key, name)}</li>`;
}

/** The board: a Prospects | Projects switch, a stage switcher for phones, then the columns. */
export function boardHtml(b: Board, kind: BoardKind, stage: string, showTest: boolean, deleted: DashboardResponse['deleted'] = []): string {
  const rows = visible<Prospect | Project>(kind === 'prospect' ? b.snapshot.prospects : b.snapshot.projects, showTest);
  const cols = BOARDS[kind];
  const cur = cols.some((c) => c.id === stage) ? stage : cols[0].id;
  const inCol = (id: string) => rows.filter((r) => columnOf(kind, statusOf(r))?.id === id);
  const pill = (v: string, label: string, on: boolean, attr: string) => `<button type="button" class="fchip" ${attr}="${v}" aria-pressed="${on}">${label}</button>`;
  const sw = `<div class="chips" role="group" aria-label="Board">${pill('prospect', 'Prospects', kind === 'prospect', 'data-board')}${pill('project', 'Projects', kind === 'project', 'data-board')}</div>`;
  const stages = `<div class="chips stage-pills" role="group" aria-label="Stage">${cols.map((c) => pill(c.id, `${esc(c.label)} <span class="n">${inCol(c.id).length}</span>`, c.id === cur, 'data-stage').replace('<button', `<button data-col="${c.id}"`)).join('')}</div>`;
  const body = rows.length
    ? `<div class="board" data-kind="${kind}">${cols.map((c, i) => {
      const cards = inCol(c.id);
      return `<section class="kcol${c.id === cur ? ' cur' : ''}" data-col="${c.id}" aria-labelledby="kc-${i}"><h3 id="kc-${i}" class="kcol-h"><span>${esc(c.label)}</span><span class="tab-n">${cards.length}</span></h3><p class="kcol-hint">${esc(c.hint)}</p>${cards.length ? `<ul class="kcards">${cards.map((r) => card(kind, r, b.cards.get(`${kind}:${r.id}`))).join('')}</ul>` : '<p class="kempty">None yet</p>'}</section>`;
    }).join('')}</div>`
    : `<div class="card empty"><p class="empty-title">Nothing in the pipeline yet. Briefs show up after the next sync.</p></div>`;
  const gone = (deleted ?? []).filter((d) => d.key.startsWith(`${kind}:`));
  return `<div class="stack board-wrap"><div class="toolbar">${sw}</div>${stages}${body}
<p class="note">Drag a card or use its menu. Moves and edits can be undone; delete can't. The bots update the brief files.</p>${gone.length ? `<p class="note">Deleted here, still in the files: ${gone.map((d) => esc(d.title)).join(', ')}.</p>` : ''}</div>`;
}

/** The drawer's board block: flags, the conflict compare, and Move, Edit, Delete. */
export function cardDrawer(kind: BoardKind, r: Prospect | Project, st?: CardState): string {
  const key = `${kind}:${r.id}`;
  const label = (f: string) => (f === 'status' ? 'Stage' : f[0].toUpperCase() + f.slice(1));
  const v = (x: unknown) => (x === null || x === undefined || x === '' ? 'Not set' : String(x));
  const cmp = st?.conflicts.length ? `<div class="conflict" role="group" aria-label="Needs your call"><p class="conflict-h">${badge('Needs your call', 'warn')} The brief changed after you did.</p><dl class="cmp"><dt></dt><dd><strong>Dashboard says</strong></dd><dd><strong>The brief says</strong></dd>${st.conflicts.map((c) => `<dt>${esc(label(c.field))}</dt><dd>${esc(v(c.mine))}</dd><dd>${esc(v(c.file))}</dd>`).join('')}</dl><div class="row-btns"><button type="button" class="btn" data-resolve="mine" data-key="${esc(key)}">Keep the dashboard</button><button type="button" class="btn" data-resolve="file" data-key="${esc(key)}">Keep the brief</button></div></div>` : '';
  const chips = `${conflictChip(st)}${kind === 'prospect' ? checkChip(r as Prospect) : ''}`;
  return `<div class="card-acts">${chips ? `<div class="drawer-badges">${chips}</div>` : ''}${cmp}<div class="row-btns"><button type="button" class="btn" data-card-move="${esc(key)}">Move to…</button><button type="button" class="btn" data-card-edit="${esc(key)}">Edit</button><button type="button" class="btn" data-card-del="${esc(key)}">Delete</button></div></div>`;
}

// ---------- prospects (Frieren: cards on phones, a 2-column grid at 768, a lean table at 1280) ----------
const CONF_RANK = (c: string | null) => (c ? CONFIDENCE.indexOf(c as never) : -1);
/** Default sort: confidence high to low, ties newest first. */
export const byConfidence = (a: Prospect, b: Prospect) => CONF_RANK(b.confidence) - CONF_RANK(a.confidence) || (b.found ?? '').localeCompare(a.found ?? '') || a.name.localeCompare(b.name);

export function prospectsHtml(all: Prospect[], query: string, status: string, b: Board | null): string {
  const q = query.trim().toLowerCase();
  const rows = all.filter((p) => (!status || p.status === status) && (!q || `${p.name} ${p.area ?? ''} ${p.note ?? ''} ${p.by ?? ''}`.toLowerCase().includes(q))).sort(byConfidence);
  const head = `<div class="psearch"><label class="field search"><span>Search</span><input id="q" type="search" value="${esc(query)}" placeholder="Name, area or note" autocomplete="off" /></label>${filterChips('pstatus', PROSPECT_STATUSES, countBy(all, (p) => p.status), status)}</div>`;
  const pcard = (p: Prospect) => {
    const key = `prospect:${p.id}`;
    return `<li class="pcard kcard" data-card="${esc(key)}"><a class="kcard-link" href="${esc(itemHref(key))}" data-item="${esc(key)}"><span class="kname">${esc(p.name)}</span></a><span class="pstatus">${statusBadge(p.status, tone(p.status), p.logged, p.fileStatus)}${conflictChip(b?.cards.get(key))}${checkChip(p)}${p.test ? '<span class="badge test">Test</span>' : ''}</span><span class="parea">${esc(p.area ?? 'Not recorded')}</span><span class="pfound">${esc(fmtDay(p.found))}</span><span class="pconf">${esc(p.confidence ?? 'Not recorded')}</span>${p.note ? `<span class="pnote">${esc(p.note)}</span>` : ''}<span class="pacts">${logButton(key, p.name)}${menuBtn(key, p.name)}</span></li>`;
  };
  const groups = PROSPECT_STATUSES.map((s) => [s, rows.filter((p) => p.status === s)] as const).filter(([, xs]) => xs.length);
  const list = rows.length
    ? `<div class="plist"><div class="phead" aria-hidden="true"><span>Name</span><span>Status</span><span>Area</span><span>Found</span><span>Confidence</span><span></span></div>${groups.map(([s, xs], i) => `<section aria-labelledby="pg-${i}"><h3 class="pgroup" id="pg-${i}">${esc(s)} <span class="n">${xs.length}</span></h3><ul class="pcards">${xs.map(pcard).join('')}</ul></section>`).join('')}</div>`
    : all.length ? `<div class="card empty"><p class="empty-title">No prospects match</p><button type="button" class="btn" data-pstatus="" data-clear>Clear filters</button></div>` : `<div class="card empty"><p class="empty-title">No prospects synced yet</p></div>`;
  return `<div class="stack">${head}<p class="count" aria-live="polite">${rows.length} of ${all.length} prospects · sorted by confidence, then newest</p>${list}</div>`;
}

// ---------- sync items in Needs you, and the stale line ----------
/** "prospects 7 to 5, projects 3 to 3" for the kinds that changed (trips: the kinds that dropped). */
const diff = (it: SyncItem) => GUARD_KINDS.filter((k) => !it.prev || it.prev[k] !== it.counts[k]).map((k) => `${k} ${it.prev ? `${it.prev[k]} to ` : ''}${it.counts[k]}`).join(', ') || 'details changed';
export function syncItems(sync: DashboardResponse['sync']): string {
  const open = (sync?.open ?? []).filter((x) => x.decision !== 'no');
  return open.length ? `<ul class="list">${open.map((it) => {
    const trip = it.kind === 'trip';
    const acts = it.decision ? `<span class="note">${trip ? 'Drop confirmed' : 'OK given'}. It posts on the next sync.</span>`
      : `<button type="button" class="btn btn-sm" data-sync="${it.id}" data-decision="ok">${trip ? 'Confirm the drop' : 'OK to sync'}</button><button type="button" class="btn btn-sm" data-sync="${it.id}" data-decision="no">${trip ? 'Keep the old data' : 'Not now'}</button>`;
    return `<li class="item"><p class="item-title">${badge(trip ? 'Sync held' : 'Sync', trip ? 'alert' : 'warn')} ${trip ? 'Big drop held' : 'Data changed'}: ${esc(diff(it))}. ${trip ? 'Check before confirming.' : 'OK to sync?'}</p><p class="item-sub">${esc(fmtTime(it.at))}</p><div class="item-meta">${acts}</div></li>`;
  }).join('')}</ul>` : '';
}
export const needsCount = (sync: DashboardResponse['sync'], b: Board | null) => (sync?.open ?? []).filter((x) => x.decision === null).length + (b?.conflicts.length ?? 0);
export function staleNote(res: DashboardResponse): string {
  const s = res.sync;
  if (!s) return '';
  const last = Math.max(s.postAt ?? 0, s.checkAt ?? 0, res.receivedAt ?? 0) || null;
  return isStale(last, res.now) ? ` · No sync check since ${fmtTime(last!)}. The daily sync may have missed a run.` : '';
}

// ---------- speed on your devices ----------
const ms = (v: number | null) => (v === null ? '—' : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const L = VITALS_LIMITS;
type Met = [string, 'load' | 'lcp' | 'inp' | 'cls' | 'draws', (v: number | null) => string];
const MET: Met[] = [['Load', 'load', ms], ['LCP', 'lcp', ms], ['INP', 'inp', ms], ['CLS', 'cls', (v) => v?.toFixed(3) ?? '—'], ['Draws', 'draws', (v) => String(v ?? '—')]];
const isOver = (r: Vital, k: Met[1]) => r[k] !== null && r[k]! > (k === 'draws' ? L.draws - 1 : L[k]);
/** One small table per page, newest first, with "over" next to anything past its budget:
 * labeled stacked rows on phones (table.rows), a table from 720 px. */
export function vitalsHtml(v: Record<string, Vital[]> = {}): string {
  const one = (page: string, label: string) => {
    const rows = v[page] ?? [], cs = page === 'office' ? MET : MET.slice(0, 4), r0 = rows[0];
    return `<section class="card card-pad"><h3>${label}</h3>${r0 ? `<table class="rows"><thead><tr><th>When</th>${cs.map((c) => `<th class="num">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><td data-label="When">${esc(fmtTime(r.at))}</td>${cs.map(([l, k, f]) => `<td class="num" data-label="${l}"><span class="v">${f(r[k])}${isOver(r, k) ? ' <span class="over">over</span>' : ''}</span></td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="note">No loads recorded yet.</p>'}</section>`;
  };
  return `<section class="section" aria-labelledby="vit-h"><div class="section-head"><h2 id="vit-h">Speed on your devices</h2><span class="aside">Real device, a trend, not a score. Last 10 loads.</span></div><div class="stack">${one('office', 'Office')}${one('dashboard', 'Dashboard')}</div></section>`;
}
