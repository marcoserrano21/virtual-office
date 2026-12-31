// 2.2: the pipeline board, the prospects list, the sync items, the brief-check chip and the speed
// panel. Pure string builders like view.ts: every value goes through esc(), so no edited card
// text, file text or number can become markup (no stored XSS). node tests them.
import { BOARDS, columnOf, nameOf, statusOf, type Board, type BoardKind, type CardState } from '../board';
import { CONFIDENCE, PROSPECT_STATUSES, type DashboardResponse, type Prospect, type Project, type SyncItem } from '../dashboard-model';
import { isStale, GUARD_KINDS } from '../sync-guard';
import { badge, countBy, esc, filterChips, fmtDay, fmtMoney, fmtTime, itemHref, visible, PROJECT_TONE, PROSPECT_TONE, type Tone } from './view';
import { logButton, statusBadge } from './taps-view';
import { COPY } from './copy';

/** 3.0: cards per board column page. A longer column pages instead of stretching the board. */
export const PAGE_SIZE = 5;

// read at call time: view.ts and this file import each other
const tone = (s: string): Tone => PROSPECT_TONE[s] ?? PROJECT_TONE[s] ?? 'plain';
export const stageChip = (s: string) => badge(s, tone(s));

/** "Brief checked" / "Unverified claim" / "Could not check": words plus tone, never colour alone. */
export function checkChip(p: Prospect): string {
  const c = p.check;
  if (!c) return '';
  return c.state === 'checked' ? badge(COPY.briefChecked, 'ok') : c.state === 'unverified' ? badge(COPY.briefUnverified, 'alert') : badge(COPY.briefUnchecked, 'plain');
}
export function checkFact(p: Prospect): [string, string] {
  const c = p.check;
  if (!c) return ['Brief check', 'Not in the brief'];
  const on = c.on ? ` on ${fmtDay(c.on)}` : '';
  return ['Brief check', c.state === 'checked' ? `Checked in a browser${on}: ${c.ctas ?? '?'} buttons, ${c.broken ?? '?'} broken` : c.state === 'unverified' ? 'The brief says something is broken, but nobody checked it in a browser. Verify it before you pitch it.' : `We couldn't load the site${on}. Nothing is known to be broken.`];
}
const conflictChip = (st?: CardState) => (st?.conflicts.length ? badge(COPY.needsCall, 'warn') : '');
/** Microcopy: card shows the decision, full note expands. First clause, capped. */
export const shortNext = (t: string) => { const clean = t.replace(/\s+/g, ' ').trim(); const cut = clean.split(/(?<=[.:;])\s/)[0]; return cut.length <= 72 ? cut : `${cut.slice(0, 69).trimEnd()}…`; };
const nextCell = (t: string | null | undefined) => !t ? 'Not set' : t.length <= 90 ? esc(t) : `<details class="gnext-fold"><summary><span class="gnext-short">${esc(shortNext(t))}</span> <span class="gnext-more">More</span></summary><span class="gnext-full">${esc(t)}</span></details>`;
export const menuBtn = (key: string, name: string) => `<button type="button" class="btn icon kmenu" data-card-menu="${esc(key)}" aria-haspopup="dialog" aria-label="Actions for ${esc(name)}" title="Actions"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>`;

function card(kind: BoardKind, r: Prospect | Project, st?: CardState): string {
  const key = `${kind}:${r.id}`, name = nameOf(r);
  const conf = kind === 'prospect' ? (r as Prospect).confidence : null;
  const pr = r as Prospect;
  const meta = (kind === 'prospect'
    ? [pr.area, conf ? COPY.confidence(conf) : null, pr.contact, pr.found ? `Found ${fmtDay(pr.found)}` : null]
    : [(r as Project).client, (r as Project).value !== null ? fmtMoney((r as Project).value) : null, (r as Project).updated ? `Updated ${fmtDay((r as Project).updated)}` : null]
  ).filter(Boolean).join(' · ') || COPY.noDetails;
  const next = kind === 'prospect' && pr.nextStep ? `<span class="knext" title="${esc(pr.nextStep)}">Next: ${esc(shortNext(pr.nextStep))}${pr.nextStepDue ? ` · due ${esc(fmtDay(pr.nextStepDue))}` : ''}</span>` : '';
  return `<li class="kcard" data-card="${esc(key)}" data-drag-card="${esc(key)}"><a class="kcard-link" href="${esc(itemHref(key))}" data-item="${esc(key)}" draggable="false"><span class="kname">${esc(name)}</span></a>${menuBtn(key, name)}${next}<span class="kmeta">${esc(meta)}</span><span class="kchips">${stageChip(statusOf(r))}${conflictChip(st)}${kind === 'prospect' ? checkChip(r as Prospect) : ''}${r.test ? '<span class="badge test">Test</span>' : ''}</span></li>`;
}

/** The page a column shows, clamped to what exists now (a move or a sync can shrink a column). */
export const colPageOf = (pages: Record<string, number> | undefined, key: string, n: number) => Math.max(0, Math.min(pages?.[key] ?? 0, Math.ceil(n / PAGE_SIZE) - 1));

/** The board: a stage switcher for phones, then the columns, 5 cards a page. */
export function boardHtml(b: Board, kind: BoardKind, stage: string, showTest: boolean, deleted: DashboardResponse['deleted'] = [], pages: Record<string, number> = {}): string {
  const rows = visible<Prospect | Project>(kind === 'prospect' ? b.snapshot.prospects : b.snapshot.projects, showTest);
  const cols = BOARDS[kind];
  const cur = cols.some((c) => c.id === stage) ? stage : cols[0].id;
  const inCol = (id: string) => rows.filter((r) => columnOf(kind, statusOf(r))?.id === id);
  const pill = (v: string, label: string, on: boolean, attr: string) => `<button type="button" class="fchip" ${attr}="${v}" aria-pressed="${on}">${label}</button>`;
  const stages = `<div class="chips stage-pills" role="group" aria-label="Stage">${cols.map((c) => pill(c.id, `${esc(c.label)} <span class="n">${inCol(c.id).length}</span>`, c.id === cur, 'data-stage').replace('<button', `<button data-col="${c.id}"`)).join('')}</div>`;
  const body = rows.length
    ? `<div class="board" data-kind="${kind}">${cols.map((c, i) => {
      const cards = inCol(c.id), n = cards.length, pg = colPageOf(pages, `${kind}:${c.id}`, n), last = Math.ceil(n / PAGE_SIZE) - 1;
      const shown = cards.slice(pg * PAGE_SIZE, pg * PAGE_SIZE + PAGE_SIZE);
      const arrow = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
      const foot = n > PAGE_SIZE ? `<div class="kcol-foot"><button type="button" class="btn icon" data-col-page="${c.id}" data-page="${pg - 1}" aria-label="${esc(COPY.prevPage(c.label))}"${pg ? '' : ' disabled'}>${arrow('M15 6l-6 6 6 6')}</button><span class="kcol-range">${esc(COPY.pageOf(pg * PAGE_SIZE + 1, pg * PAGE_SIZE + shown.length, n))}</span><button type="button" class="btn icon" data-col-page="${c.id}" data-page="${pg + 1}" aria-label="${esc(COPY.nextPage(c.label))}"${pg < last ? '' : ' disabled'}>${arrow('M9 6l6 6-6 6')}</button></div>` : '';
      return `<section class="kcol${c.id === cur ? ' cur' : ''}" data-col="${c.id}" data-drop-col="${c.id}" aria-labelledby="kc-${i}"><h2 id="kc-${i}" class="kcol-h"><span>${esc(c.label)}</span><span class="tab-n">${n}</span></h2>${n ? `<ul class="kcards">${shown.map((r) => card(kind, r, b.cards.get(`${kind}:${r.id}`))).join('')}</ul>` : `<p class="kempty">${esc(COPY.colEmpty)}</p>`}${foot}</section>`;
    }).join('')}</div>`
    : `<div class="card empty"><p class="empty-title">${esc(kind === 'prospect' ? COPY.boardEmpty : COPY.noProjectsTitle)}</p><p>${esc(kind === 'prospect' ? 'Add one, or sync briefs.' : COPY.noProjectsBody)}</p><div class="empty-cta">${kind === 'prospect' ? `<button type="button" class="btn btn-sm btn-primary" data-add-prospect aria-haspopup="dialog">${esc(COPY.addProspect)}</button>` : ``}</div></div>`;
  void deleted;
  return `<div class="stack board-wrap">${stages}${body}</div>`;
}

/** The drawer's board block: conflict compare only (primary actions live in the sticky drawer footer, brief check in info). */
export function cardDrawer(kind: BoardKind, r: Prospect | Project, st?: CardState): string {
  const key = `${kind}:${r.id}`;
  const label = (f: string) => (f === 'status' ? 'Stage' : f[0].toUpperCase() + f.slice(1));
  const v = (x: unknown) => (x === null || x === undefined || x === '' ? 'Not set' : String(x));
  const cmp = st?.conflicts.length ? `<div class="conflict" role="group" aria-label="${esc(COPY.needsCall)}"><p class="conflict-h">${badge(COPY.needsCall, 'warn')} ${esc(COPY.conflictLead)}</p><dl class="cmp"><dt></dt><dd><strong>${esc(COPY.dashSays)}</strong></dd><dd><strong>${esc(COPY.briefSays)}</strong></dd>${st.conflicts.map((c) => `<dt>${esc(label(c.field))}</dt><dd>${esc(v(c.mine))}</dd><dd>${esc(v(c.file))}</dd>`).join('')}</dl><div class="row-btns"><button type="button" class="btn" data-resolve="mine" data-key="${esc(key)}">${esc(COPY.keepMine)}</button><button type="button" class="btn" data-resolve="file" data-key="${esc(key)}">${esc(COPY.keepBrief)}</button></div></div>` : '';
  const conflictOnly = conflictChip(st);
  if (!cmp && !conflictOnly) return '';
  return `<div class="card-acts">${conflictOnly ? `<div class="drawer-badges">${conflictOnly}</div>` : ''}${cmp}</div>`;
}

// ---------- prospects (Frieren: cards on phones, a 2-column grid at 768, a lean table at 1280) ----------
const CONF_RANK = (c: string | null) => (c ? CONFIDENCE.indexOf(c as never) : -1);
/** Default sort: confidence high to low, ties newest first. */
export const byConfidence = (a: Prospect, b: Prospect) => CONF_RANK(b.confidence) - CONF_RANK(a.confidence) || (b.found ?? '').localeCompare(a.found ?? '') || a.name.localeCompare(b.name);

/** Marco Dec 31: the prospects grid shows the first 10, then pages. */
export const GRID_PAGE_SIZE = 10;
/** Clamp a grid page to what exists now (filters or a sync can shrink the list). */
export const gridPageOf = (page: number | undefined, n: number) => Math.max(0, Math.min(page ?? 0, Math.ceil(n / GRID_PAGE_SIZE) - 1));

export function prospectsHtml(all: Prospect[], query: string, status: string, b: Board | null, filtersOpen = false, page = 0, selected: string[] = []): string {
  const q = query.trim().toLowerCase();
  const rows = all.filter((p) => (!status || p.status === status) && (!q || `${p.name} ${p.area ?? ''} ${p.note ?? ''} ${p.by ?? ''} ${p.nextStep ?? ''}`.toLowerCase().includes(q))).sort(byConfidence);
  const pg = gridPageOf(page, rows.length), last = Math.max(0, Math.ceil(rows.length / GRID_PAGE_SIZE) - 1);
  const shown = rows.slice(pg * GRID_PAGE_SIZE, pg * GRID_PAGE_SIZE + GRID_PAGE_SIZE);
  const sel = new Set(selected);
  const fCount = status ? 1 : 0;
  const head = `<div class="psearch filter-wrap"><div class="filter-bar-top"><label class="field search filter-search"><span class="sr-only">${esc(COPY.searchProspects)}</span><input id="q" type="search" value="${esc(query)}" placeholder="${esc(COPY.searchPlaceholder)}" autocomplete="off" /></label><details class="filter-sheet" data-filter-sheet="work"${filtersOpen ? ' open' : ''}><summary class="filter-sheet-btn"><span>Filters</span>${fCount ? `<span class="filter-count">${fCount}</span>` : ''}</summary><div class="filter-sheet-body">${filterChips('pstatus', PROSPECT_STATUSES, countBy(all, (p) => p.status), status)}</div></details></div></div>
  <div class="bulk-bar" data-bulk-bar${sel.size ? '' : ' hidden'}><span data-bulk-count>${sel.size ? `${sel.size} selected` : ''}</span><button type="button" class="btn btn-sm" data-bulk-stage="Contacted">Move to Contacted</button><button type="button" class="btn btn-sm" data-bulk-stage="Recommended">Park on bench</button><button type="button" class="btn btn-sm btn-quiet" data-bulk-clear>Clear</button></div>`;
  const stageOpts = (cur: string) => PROSPECT_STATUSES.map((s)=>`<option value="${esc(s)}"${s===cur?' selected':''}>${esc(s)}</option>`).join('');
  const grow = (p: Prospect) => {
    const key = `prospect:${p.id}`;
    return `<li class="grow" data-card="${esc(key)}">
      <span class="gcell gname"><label class="bulk-check"><input type="checkbox" data-bulk-select="${esc(key)}" aria-label="Select ${esc(p.name)}"${sel.has(key) ? ' checked' : ''} /></label><a class="kcard-link" href="${esc(itemHref(key))}" data-item="${esc(key)}"><span class="kname">${esc(p.name)}</span></a>${p.test ? '<span class="badge test">Test</span>' : ''}</span>
      <span class="gcell gstage" data-label="Stage"><label class="sr-only" for="stage-${esc(p.id)}">Stage for ${esc(p.name)}</label><select id="stage-${esc(p.id)}" data-inline-stage="${esc(key)}">${stageOpts(p.status)}</select></span>
      <span class="gcell gnext" data-label="Next">${nextCell(p.nextStep)}</span>
      <span class="gcell gdue" data-label="Due">${p.nextStepDue ? esc(fmtDay(p.nextStepDue)) : '—'}</span>
      <span class="gcell gowner" data-label="Owner">Iggy</span>
      <span class="gcell gcontact" data-label="Contact">${esc(p.contact ?? p.area ?? 'Not recorded')}</span>
      <span class="gcell gconf" data-label="Confidence">${esc(p.confidence ?? '—')}</span>
      <span class="gcell gacts"><span class="row-acts">${logButton(key, p.name)}${menuBtn(key, p.name)}</span></span>
    </li>`;
  };
  const arrow = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const pager = rows.length > GRID_PAGE_SIZE ? `<nav class="grid-pager" aria-label="Prospects pages"><button type="button" class="btn icon" data-grid-page="${pg - 1}" aria-label="${esc(COPY.prevPage('prospects'))}"${pg ? '' : ' disabled'}>${arrow('M15 6l-6 6 6 6')}</button><span class="grid-range">${esc(COPY.pageOf(pg * GRID_PAGE_SIZE + 1, pg * GRID_PAGE_SIZE + shown.length, rows.length))} · Page ${pg + 1} of ${last + 1}</span><button type="button" class="btn icon" data-grid-page="${pg + 1}" aria-label="${esc(COPY.nextPage('prospects'))}"${pg < last ? '' : ' disabled'}>${arrow('M9 6l6 6-6 6')}</button></nav>` : '';
  const list = rows.length
    ? `<div class="grid-wrap"><div class="ghead" aria-hidden="true"><span>Name</span><span>Stage</span><span>Next</span><span>Due</span><span>Owner</span><span>Contact</span><span>Confidence</span><span></span></div><ul class="grows">${shown.map(grow).join('')}</ul>${pager}</div>`
    : all.length ? `<div class="card empty"><p class="empty-title">${esc(COPY.noMatchTitle)}</p><div class="empty-cta"><button type="button" class="btn" data-pstatus="" data-clear>${esc(COPY.clearFilters)}</button></div></div>` : `<div class="card empty"><p class="empty-title">${esc(COPY.noProspects)}</p><p>Add one, or sync briefs.</p><div class="empty-cta"><button type="button" class="btn btn-sm btn-primary" data-add-prospect aria-haspopup="dialog">${esc(COPY.addProspect)}</button></div></div>`;
  return `<div class="stack">${head}<p class="count" aria-live="polite">${esc(COPY.countOf(rows.length, all.length))}</p>${list}</div>`;
}

// ---------- sync items in Needs you, and the stale line ----------
/** "prospects 7 to 5, projects 3 to 3" for the kinds that changed (trips: the kinds that dropped). */
const diff = (it: SyncItem) => GUARD_KINDS.filter((k) => !it.prev || it.prev[k] !== it.counts[k]).map((k) => `${k} ${it.prev ? `${it.prev[k]} to ` : ''}${it.counts[k]}`).join(', ') || 'details changed';
export function syncItems(sync: DashboardResponse['sync']): string {
  const open = (sync?.open ?? []).filter((x) => x.decision !== 'no');
  return open.length ? `<ul class="list">${open.map((it) => {
    const trip = it.kind === 'trip';
    const acts = it.decision ? `<span class="note">${trip ? 'Drop confirmed' : 'Approved'}. It posts on the next sync.</span>`
      : `<button type="button" class="btn btn-sm" data-sync="${it.id}" data-decision="ok">${trip ? 'Confirm the drop' : 'OK to sync'}</button><button type="button" class="btn btn-sm" data-sync="${it.id}" data-decision="no">${trip ? 'Keep the old data' : 'Not now'}</button>`;
    return `<li class="item"><p class="item-title">${badge(trip ? 'Sync held' : 'Sync', trip ? 'alert' : 'warn')} ${esc(trip ? COPY.syncHeld(diff(it)) : COPY.syncChanged(diff(it)))}</p><p class="item-sub">${esc(fmtTime(it.at))}</p><div class="item-meta">${acts}</div></li>`;
  }).join('')}</ul>` : '';
}
export const needsCount = (sync: DashboardResponse['sync'], b: Board | null) => (sync?.open ?? []).filter((x) => x.decision === null).length + (b?.conflicts.length ?? 0);
export function staleNote(res: DashboardResponse): string {
  const s = res.sync;
  const last = Math.max(s?.postAt ?? 0, s?.checkAt ?? 0, res.receivedAt ?? 0) || null;
  return isStale(last, res.now) ? COPY.stale(fmtTime(last!)) : '';
}

