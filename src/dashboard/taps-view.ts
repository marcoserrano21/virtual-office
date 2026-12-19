// 2.1: one-tap logging on the Dashboard: the Log button, the Log sheet, the Follow-up due list,
// the drawer's "Your log", and "Logged, not in files". Pure HTML builders (node tests them);
// every value goes through esc(). main.ts wires the clicks: [data-tap] posts one tap,
// [data-log] opens the sheet, [data-undo] undoes a tap, [data-frule-edit] edits the rule.
import {
  addDays, etDay, HOURS_WEEKS_BACK, paidEarliest, PROPOSAL_STAGES, STATE_LABEL, weekOf,
  type FollowupDue, type FollowupRule, type ItemLog, type LogState, type Tap, type TapKind,
} from '../dashboard-taps';
import { statusText, type DashboardSnapshot } from '../dashboard-model';
import { badge, esc, fmtDay, fmtTime, CAPACITY, type Tone } from './view';
import { COPY } from './copy';

export const TAP_LABEL: Record<TapKind, string> = {
  sent: 'Sent', replied: 'Replied', followup: 'Follow-up needed', done: 'Done', snooze: 'Snoozed 3 days', hours: 'Hours', paid: 'Paid', approved: 'Approved', changes: 'Changes requested',
};

/** The taps a row offers in its Log sheet, from the scope: proposals Sent, Replied, Paid; projects Hours, Paid. */
export function tapsOffered(key: string, s: DashboardSnapshot | null): TapKind[] {
  const kind = key.slice(0, key.indexOf(':'));
  if (kind === 'comm' || kind === 'prospect') return ['sent', 'replied', 'followup'];
  const p = s?.projects.find((x) => `project:${x.id}` === key);
  if (p && (PROPOSAL_STAGES as readonly string[]).includes(p.stage)) return ['sent', 'replied', 'paid'];
  return ['hours', 'paid'];
}

/** The Log button on a row. 44 px, with the item named for screen readers. */
export const logButton = (key: string, name: string) =>
  `<button type="button" class="btn btn-sm log-btn" data-log="${esc(key)}" aria-haspopup="dialog"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Log<span class="sr-only"> for ${esc(name)}</span></button>`;

/**
 * One status chip per row: the winner of the merge. When your tap won, the chip says what you
 * logged, a quiet visible "logged by you" follows, and if the file says something else, one short
 * line says so ("File: Draft prepared."). Otherwise it is the file's status as before.
 */
export function statusBadge(status: string, tone: Tone | undefined, state: LogState | null | undefined, fileStatus?: string | null): string {
  if (!state) return badge(statusText(status), tone ?? 'plain');
  const t: Tone = state === 'replied' ? 'ok' : state === 'followup' ? 'alert' : 'info';
  const label = STATE_LABEL[state];
  const file = fileStatus ? statusText(fileStatus) : null;
  return `${badge(label, t, 'logged')}<span class="tap-mark">logged by you</span>${file && file !== label ? `<span class="file-was">File: ${esc(file)}.</span>` : ''}`;
}

/** The weeks Hours can go to: this week and 8 back, newest first. */
export function hoursWeeks(now: number): string[] {
  const w = weekOf(etDay(now));
  return Array.from({ length: HOURS_WEEKS_BACK + 1 }, (_, i) => addDays(w, -7 * i));
}

const tapLine = (t: Tap) => {
  const v = t.value as Record<string, unknown> | null;
  const what = t.kind === 'hours' && v ? `${v.hours} h, week of ${fmtDay(String(v.week))}`
    : t.kind === 'paid' && v ? `$${Number(v.amount).toLocaleString('en-US')} on ${fmtDay(String(v.date))}`
    : t.kind === 'snooze' && v ? `until ${fmtDay(String(v.until))}` : '';
  return `${TAP_LABEL[t.kind]}${what ? `: ${what}` : ''}`;
};

/** The list of one item's taps, newest first, with Undo on the live ones. */
export function tapList(taps: Tap[], key: string, limit = 12): string {
  const mine = taps.filter((t) => t.key === key).sort((a, b) => b.at - a.at || b.id - a.id).slice(0, limit);
  if (!mine.length) return '<p class="note">Nothing logged yet.</p>';
  return `<ul class="tap-list">${mine.map((t) => `<li class="tap-row${t.undoneAt ? ' undone' : ''}"><span class="tap-what">${esc(tapLine(t))}<span class="tap-when">${esc(fmtTime(t.at))}${t.undoneAt ? ` · undone ${esc(fmtTime(t.undoneAt))}` : ''}</span></span><span class="row-acts">${t.undoneAt ? '<span class="note">Undone</span>' : `<button type="button" class="btn btn-sm" data-undo="${t.id}">Undo<span class="sr-only"> ${esc(tapLine(t))}</span></button>`}<button type="button" class="btn btn-sm btn-quiet del-btn" data-tap-del="${t.id}" data-tap-label="${esc(tapLine(t))}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-del"/></svg>Delete<span class="sr-only"> log entry ${esc(tapLine(t))}</span></button></span></li>`).join('')}</ul>`;
}

/** The drawer section: what the files say, what you logged, and the log itself. */
export function drawerLog(key: string, fileStatus: string | null, log: ItemLog | undefined, taps: Tap[], name: string, withButton = true): string {
  if (!/^(comm|prospect|project):/.test(key)) return '';
  let both = '';
  if (log?.tapped && fileStatus) {
    both = log.fileWins
      ? `<p class="note">The file moved on after your tap, so the file wins: it says <strong>${esc(statusText(fileStatus))}</strong>. You logged <strong>${esc(STATE_LABEL[log.tapped.state])}</strong> on ${esc(fmtTime(log.tapped.at))}.</p>`
      : `<p class="note">You logged <strong>${esc(STATE_LABEL[log.tapped.state])}</strong> on ${esc(fmtTime(log.tapped.at))}. The file says <strong>${esc(statusText(fileStatus))}</strong>. Your tap wins until the file moves further along.</p>`;
  }
  const hrs = log?.hours.reduce((a, h) => a + h.hours, 0) ?? 0;
  const paid = log?.paid.reduce((a, p) => a + p.amount, 0) ?? 0;
  const sums = hrs || paid ? `<p class="note">${hrs ? `${Math.round(hrs * 100) / 100} h logged` : ''}${hrs && paid ? ' · ' : ''}${paid ? `$${paid.toLocaleString('en-US')} paid` : ''}</p>` : '';
  const mineCount = taps.filter((t) => t.key === key).length;
  return `<section class="drawer-log" aria-labelledby="drawer-log-h"><details class="drawer-fold"${log?.fileWins ? ' open' : ''}><summary><span id="drawer-log-h">Activity log (${mineCount})</span></summary><div class="drawer-fold-body">${withButton ? `<div class="row-btns act-row">${logButton(key, name)}</div>` : ''}${both}${sums}${tapList(taps, key)}</div></details></section>`;
}

/** The Log sheet's body for one item. */
export function logSheet(key: string, name: string, offered: TapKind[], now: number, weekHours: (week: string) => number): string {
  const quick = offered.filter((k) => k === 'sent' || k === 'replied' || k === 'followup');
  const weeks = hoursWeeks(now);
  const thisWeek = weeks[0];
  const buttons = quick.map((k) => `<button type="button" class="btn tap-btn" data-tap="${k}" data-key="${esc(key)}">${esc(TAP_LABEL[k])}</button>`).join('');
  const hours = offered.includes('hours') ? `<form class="log-form" data-form="hours" novalidate>
<h3>Hours</h3>
<div class="log-fields"><label class="field"><span>Hours</span><input name="hours" type="text" inputmode="decimal" autocomplete="off" required aria-describedby="log-hours-h log-err" /></label>
<label class="field"><span>Week</span><select name="week">${weeks.map((w, i) => `<option value="${esc(w)}"${i ? '' : ' selected'}>${i ? `Week of ${esc(fmtDay(w))}` : `This week (${esc(fmtDay(w))})`}</option>`).join('')}</select></label></div>
<p class="hint" id="log-hours-h" data-hours-hint data-week-hours='${esc(JSON.stringify(Object.fromEntries(weeks.map((w) => [w, weekHours(w)]))))}'>${esc(hoursHint(weekHours(thisWeek), 0))}</p>
<button type="submit" class="btn btn-primary">Log hours</button></form>` : '';
  const paid = offered.includes('paid') ? `<form class="log-form" data-form="paid" novalidate>
<h3>Paid</h3>
<div class="log-fields"><label class="field"><span>Amount in dollars</span><input name="amount" type="text" inputmode="numeric" autocomplete="off" required aria-describedby="log-err" /></label>
<label class="field"><span>Paid on</span><input name="date" type="date" value="${esc(etDay(now))}" max="${esc(etDay(now))}" min="${esc(paidEarliest(etDay(now)))}" required /></label></div>
<button type="submit" class="btn btn-primary">Log payment</button></form>` : '';
  // 2.2: board items (prospects, projects) end the grid with Delete…, which opens the permanent-delete confirm
  const del = /^(prospect|project|comm):/.test(key) ? `<button type="button" class="btn tap-del" data-close data-card-del="${esc(key)}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-del"/></svg>Delete…</button>` : '';
  return `${buttons + del ? `<div class="tap-grid" role="group" aria-label="Log a status">${buttons}${del}</div>` : ''}${hours}${paid}
<p id="log-err" class="form-err" role="alert"></p>
<p class="note">Sent, Replied and Follow-up save with the time, and you can undo them. Nothing is sent to anyone.${del ? ' Delete is permanent.' : ''}</p>
<details class="goal-log"><summary>This item's log</summary>${'<div data-log-list></div>'}</details>`;
}

/** "6 h this week of 24 planned, 30 max" while typing in the Hours sheet. */
export function hoursHint(logged: number, adding: number): string {
  const total = Math.round((logged + (Number.isFinite(adding) ? adding : 0)) * 100) / 100;
  const over = total > CAPACITY.max ? ' Over the 30 hour max.' : total > CAPACITY.planned ? ' Over the 24 planned.' : '';
  return `${total} h of ${CAPACITY.planned} planned, ${CAPACITY.max} max.${over} Quarter hours, up to 80.`;
}

/** The Follow-up due section on the overview, right after Needs you. */
export function followupSection(due: FollowupDue[], rule: FollowupRule, showTest: boolean, now: number): string {
  const list = due.filter((d) => showTest || !d.test);
  const ruleLine = `<p class="note pad">${COPY.followupRule(rule.days)} <button type="button" class="linkish" data-frule-edit>${esc(COPY.editRule)}</button></p>`;
  const items = list.length
    ? `<ul class="list">${list.map((d) => `<li class="item fu-item"><p class="item-title"><a class="row-link" href="#${esc(d.key)}" data-item="${esc(d.key)}">${esc(d.who ?? d.title)}</a>${d.test ? ' <span class="badge test">Test</span>' : ''}</p><p class="item-sub">${esc(d.who && d.who !== d.title ? `${d.title} · ` : '')}${d.reason === 'marked' ? esc(COPY.followupMarked) : `${esc(COPY.followupSent(fmtDay(d.sentDay)))} · auto date ${esc(fmtDay(d.dueDay))} (+${rule.days} business ${rule.days === 1 ? 'day' : 'days'} after outreach)`}${d.daysOverdue > 0 ? esc(COPY.followupOver(d.daysOverdue)) : ''}</p>
<div class="fu-acts" role="group" aria-label="${esc(`Follow-up for ${d.who ?? d.title}`)}"><button type="button" class="btn btn-sm btn-primary" data-tap="replied" data-key="${esc(d.key)}">Replied</button><details class="act-menu"><summary class="btn icon kmenu" aria-label="${esc(`More actions for ${d.who ?? d.title}`)}" aria-haspopup="menu" title="More actions"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="act-menu-pop down" role="menu"><button type="button" role="menuitem" class="menu-act" data-tap="snooze" data-key="${esc(d.key)}">Snooze 3 days</button><button type="button" role="menuitem" class="menu-act" data-tap="done" data-key="${esc(d.key)}">Done</button></div></details></div></li>`).join('')}</ul>`
    : `<div class="empty"><p class="empty-title">${esc(COPY.followupNoneTitle)}</p><p>${esc(COPY.followupNoneBody(rule.days))}</p><div class="empty-cta"><button type="button" class="btn btn-sm" data-compose-open aria-haspopup="dialog">Log a message</button></div></div>`;
  void now;
  return `<section class="card section fu" aria-labelledby="fu-h">
<div class="section-head"><h2 id="fu-h" tabindex="-1">${esc(COPY.followupDue)}${list.length ? ` <span class="sr-only">:</span><span class="tab-n">${list.length}</span>` : ''}</h2></div>
${items}
${ruleLine}
</section>`;
}

/** Merge rule 5: taps on items that are no longer in the sync. */
const KIND_LABEL: Record<string, string> = { comm: 'Message', prospect: 'Prospect', project: 'Project' };
/** "sample-portfolio-refresh" reads as "Sample portfolio refresh" when no title was stored. */
export const tidyId = (id: string) => { const s = id.replace(/[-_]+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : id; };
/** Levi P3: an orphan's name: the title stored with its newest tap, else the tidied id. "Project: Portfolio refresh". */
export function orphanTitle(key: string, taps: Tap[]): string {
  const i = key.indexOf(':');
  const title = [...taps].filter((t) => t.key === key && t.title).sort((a, b) => b.id - a.id)[0]?.title;
  return `${KIND_LABEL[key.slice(0, i)] ?? 'Item'}: ${title ?? tidyId(key.slice(i + 1))}`;
}
export function orphansSection(orphans: ItemLog[], taps: Tap[]): string {
  if (!orphans.length) return '';
  return `<section class="card card-pad section" aria-labelledby="orph-h">
<div class="section-head"><h2 id="orph-h">${esc(COPY.orphansTitle)}</h2><span class="aside">${orphans.length}</span></div>
<p class="note">${esc(COPY.orphansBody)}</p>
${orphans.map((o) => `<div class="orphan"><h3>${esc(orphanTitle(o.key, taps))}</h3>${tapList(taps, o.key, 5)}</div>`).join('')}
</section>`;
}
