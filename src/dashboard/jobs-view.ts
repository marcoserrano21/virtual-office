import { approvalSla, bulkApprovePreview } from '../audit-fixes';
// 3.1: Jobs. Pure HTML builders like view.ts (node can test them); every value goes
// through esc(). main.ts wires the clicks and forms:
//   [data-job-open] workspace, [data-job-new] manual create, [data-job-act] card menu,
//   [data-job-form] add task / deliverable / handoff, [data-approve] Today inbox.
// Types and the two pure helpers come from ../job (the backend contract); the dashboard
// response gains jobs + approvalInvoices there too, read defensively until it lands.
import { currencyOr, formatCurrencyMinor } from '../intl';
import {
  DELIVERABLE_TYPES, JOB_STATUSES, canTransitionDeliverable, canTransitionJob, isOverdueDay,
  jobProgress, missingDeliverables, openTasksForCompletion, phasesFor, requiredDeliverables, splitCents, timelineExpectation,
  type ApprovalInvoice, type Deliverable, type Handoff, type Job, type JobFull, type JobTask,
} from '../job';
import { autofillHandoff } from '../autofill';
import { addDays, etToday, formatProposalPrice, type ProposalDraft } from '../proposal';
import { normalizeName } from '../manual-prospect';
import type { DashboardResponse, DashboardSnapshot } from '../dashboard-model';
import { JOB_SPRINT_NAMES } from '../job';
import { badge, copyIconBtn, esc, fmtDay, fmtTime, visible, type Tone } from './view';
import { ageLabel, ageTone, inboxScore } from '../ops';
import { agreementCardHtml, agreementInboxSub, pendingAgreements } from './agreement-view';

export const jobsOf = (res: DashboardResponse | null | undefined): JobFull[] => res?.jobs ?? [];
export const approvalInvoicesOf = (res: DashboardResponse | null | undefined): ApprovalInvoice[] => res?.approvalInvoices ?? [];

export const sprintLabel = (s: Job['sprint']) => JOB_SPRINT_NAMES[s] ?? s;
export const moneyCents = (c: number, currency: string='USD') => formatCurrencyMinor(c,currencyOr(currency));
export const jobPriceLabel = (job: Pick<Job, 'priceCents' | 'currency' | 'test'>): string =>
  job.test
    ? `${formatProposalPrice(job.priceCents, currencyOr(job.currency))} sample`
    : `${moneyCents(job.priceCents, job.currency)} ${job.currency ?? 'USD'}`;

const JOB_TONE: Record<Job['status'], Tone> = { Active: 'ok', Blocked: 'alert', QA: 'warn', Delivered: 'info', Closed: 'plain' };
const DELIV_TONE: Record<Deliverable['status'], Tone> = { Draft: 'warn', Approved: 'ok', Delivered: 'info' };
const HANDOFF_TONE: Record<Handoff['status'], Tone> = { Draft: 'warn', Approved: 'ok', Sent: 'info' };
const TASK_LABEL: Record<JobTask['status'], string> = { todo: 'To do', doing: 'Doing', blocked: 'Blocked', done: 'Done' };

const dots = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
/** The one 3-dot menu (same <details> pattern as proposal drafts). down: opens below the button. */
const actMenu = (label: string, items: string, down = false) =>
  `<details class="act-menu"><summary class="btn icon kmenu" aria-label="${esc(label)}" aria-haspopup="menu" title="${esc(label)}">${dots}</summary><div class="act-menu-pop${down ? ' down' : ''}" role="menu" aria-label="${esc(label)}">${items}</div></details>`;
const menuItem = (attrs: string, label: string, danger = false) =>
  `<button type="button" role="menuitem" class="menu-act${danger ? ' del-btn' : ''}" ${attrs}>${esc(label)}</button>`;

interface Progress { done: number; total: number; percent: number; next: JobTask | null; blocked: number; blockedTitle: string | null }
function progressOf(tasks: JobTask[]): Progress {
  const p = jobProgress(tasks);
  const blocked = Array.isArray(p.blocked) ? p.blocked.length : typeof p.blocked === 'number' ? p.blocked : p.blocked ? 1 : 0;
  const blockedTitle = Array.isArray(p.blocked) ? p.blocked[0]?.title ?? null : null;
  return { done: p.done, total: p.total, percent: Math.max(0, Math.min(100, Math.round(p.percent))), next: p.next ?? null, blocked, blockedTitle };
}
const progressBar = (p: Progress, label: string) =>
  `<span class="meter job-meter" role="meter" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.percent}" aria-valuetext="${p.done} of ${p.total} tasks done, ${p.percent}%"><span data-w="${p.percent}"></span></span>`;

// ---------- Work tab: the Jobs section above the board ----------

function jobCard(full: JobFull): string {
  const { job } = full;
  const p = progressOf(full.tasks);
  const id = esc(String(job.id));
  const openSprint = openTasksForCompletion(full.tasks, job.status === 'Closed' ? 'Closed' : 'Delivered').length;
  const hasVoid = (kind: 'deposit' | 'final') =>
    !full.invoices.some((i) => i.kind === kind && !i.deletedAt && !/void/i.test(i.status)) && full.invoices.some((i) => i.kind === kind && (!!i.deletedAt || /void/i.test(i.status)));
  const menu = [
    canTransitionJob(job.status, 'QA') ? menuItem(`data-job-act="status:QA" data-job-id="${id}"`, 'Mark QA') : '',
    canTransitionJob(job.status, 'Delivered') ? menuItem(`data-job-act="status:Delivered" data-job-id="${id}"`, 'Mark delivered') : '',
    menuItem(`data-job-act="${hasVoid('deposit') ? 'reissue:deposit' : 'invoice:deposit'}" data-job-id="${id}"`, hasVoid('deposit') ? 'Re-issue deposit invoice' : 'Create deposit invoice'),
    menuItem(`data-job-act="${hasVoid('final') ? 'reissue:final' : 'invoice:final'}" data-job-id="${id}"`, hasVoid('final') ? 'Re-issue final invoice' : 'Create final invoice'),
    menuItem(`data-job-act="handoff" data-job-id="${id}"`, 'Generate handoff'),
    canTransitionJob(job.status, 'Closed') ? menuItem(`data-job-act="status:Closed" data-job-id="${id}"`, 'Close job', true) : '',
    menuItem(`data-job-del="${id}"`, 'Delete job', true),
  ].join('');
  const tzMatters = job.country && !/^(united states|usa|us)$/i.test(job.country.trim());
  const metaParts = [sprintLabel(job.sprint), jobPriceLabel(job), tzMatters ? job.country : '', tzMatters && job.timezone !== 'America/New_York' ? job.timezone : '', job.dueDate ? `Due ${fmtDay(job.dueDate)}` : ''].filter(Boolean);
  return `<li class="card job-card">
<div class="job-card-head"><button type="button" class="job-open" data-job-open="${id}" aria-haspopup="dialog" aria-label="Open workspace for ${esc(job.client)}"><span class="kname">${esc(job.client)}</span></button>${actMenu(`Actions for ${job.client}`, menu, true)}</div>
<p class="job-meta">${esc(metaParts.join(' · '))}</p>
<div class="job-progress">${progressBar(p, `Progress for ${job.client}`)}<span class="job-pct">${p.percent}%</span></div>
<p class="job-next">${esc(nextLine(full))}</p>
${p.blocked ? `<p class="job-blocked">${badge(`${p.blocked} blocked`, 'alert')}${p.blockedTitle ? ` ${esc(p.blockedTitle)}` : ''}</p>` : ''}
<p class="job-card-foot">${job.test ? '<span class="badge test">Sample</span>' : ''}${badge(job.phase, 'info')}${badge(job.status, JOB_TONE[job.status])}${(job.status === 'Delivered' || job.status === 'Closed') && openSprint > 0 ? badge(`${openSprint} open`, 'warn') : ''}${isOverdueDay(job.dueDate, etToday(Date.now())) && job.status !== 'Delivered' && job.status !== 'Closed' ? badge('Overdue', 'alert') : ''}<span class="job-count">${p.done}/${p.total} tasks</span></p>
</li>`;
}

export function jobsSectionHtml(res: DashboardResponse | null | undefined, showTest = false): string {
  const allJobs = jobsOf(res);
  const jobs = showTest ? allJobs : allJobs.filter((j) => !j.job.test);
  const open = jobs.filter((j) => j.job.status !== 'Closed');
  const closed = jobs.filter((j) => j.job.status === 'Closed');
  const sorted = [...open, ...closed];
  const body = sorted.length
    ? `<ul class="job-grid">${sorted.map(jobCard).join('')}</ul>`
    : `<div class="card empty"><p class="empty-title">No jobs yet</p><p>Create a job from an approved proposal, or use New job above to track tasks, deliverables, invoices and handoff.</p></div>`;
  return `<section class="section jobs" aria-labelledby="jobs-h">
<div class="section-head"><h2 id="jobs-h">Jobs${jobs.length ? ` <span class="tab-n">${open.length} open</span>` : ''}</h2><button type="button" class="btn btn-sm btn-primary" data-job-new aria-haspopup="dialog">New job</button></div>
${body}
</section>`;
}

/** 3.4.6: prospect/project drawer Job section — Open job if linked, Link existing job if standalone matches, Create job only for Won (or Delivered/Closed project). */
export function prospectJobSectionHtml(
  key: string,
  kind: 'prospect' | 'project',
  row: { name?: string; title?: string; client?: string | null; status?: string; stage?: string },
  jobs: readonly JobFull[],
  proposals: readonly ProposalDraft[],
): string {
  const clientName = row.name ?? row.client ?? row.title ?? '';
  const propIds = kind === 'prospect'
    ? new Set(proposals.filter((p) => p.prospectKey === key && p.id !== null).map((p) => p.id!))
    : new Set<number>();
  const linked = kind === 'prospect'
    ? jobs.find((j) => j.job.prospectKey === key || (j.job.proposalId !== null && propIds.has(j.job.proposalId)))
    : undefined;
  if (linked) {
    return `<section class="marco-note"><strong class="sect-label">Job</strong><p class="drawer-badges">${badge(linked.job.status, JOB_TONE[linked.job.status])}${linked.job.test ? '<span class="badge test">Sample</span>' : ''}</p><p class="note">${esc(nextLine(linked))}</p><div class="row-btns act-row"><button type="button" class="btn btn-sm btn-primary" data-job-open="${linked.job.id}" aria-haspopup="dialog">Open job</button></div></section>`;
  }
  const standalone = kind === 'prospect' && clientName
    ? jobs.find((j) => !j.job.prospectKey && normalizeName(j.job.client) === normalizeName(clientName))
    : undefined;
  if (standalone) {
    return `<section class="marco-note"><strong class="sect-label">Job</strong><p class="note">${esc(sprintLabel(standalone.job.sprint))} · ${esc(standalone.job.status)}${standalone.job.test ? ' · Sample' : ''} matches this client name (unlinked).</p><div class="row-btns act-row"><button type="button" class="btn btn-sm btn-primary" data-job-link="${standalone.job.id}:${esc(key)}">Link existing job</button><button type="button" class="btn btn-sm" data-job-open="${standalone.job.id}" aria-haspopup="dialog">Open job</button></div></section>`;
  }
  const canCreate = kind === 'prospect' ? row.status === 'Won' : (row.stage === 'Delivered' || row.stage === 'Closed');
  if (!canCreate) return '';
  return `<section class="marco-note"><strong class="sect-label">Job</strong><p class="note">Start a job here to keep checklist, deliverables, invoices and handoff together.</p><div class="row-btns act-row"><button type="button" class="btn btn-sm btn-primary" data-job-from="${kind === 'prospect' ? esc(key) : ''}" data-client="${esc(clientName)}" aria-haspopup="dialog">Create job…</button></div></section>`;
}

// ---------- Today: the approval inbox (3.2: one queue, money + age) ----------

export interface InboxItem {
  key: string;
  kind: string;
  title: string;
  sub: string;
  valueCents: number;
  createdAt: number;
  primary: string;
  /** 3.3: Approve / Request changes / Copy draft footer for approval rows. */
  footer?: string;
  /** Secondary actions, rendered only inside the 3-dot menu popup. */
  menu: string;
  /** Card-tap target: same destination as the menu Open item, or null. */
  open: OpenAct | null;
  snoozedUntil: number | null;
}
const primaryBtn = (attrs: string, label: string, disabled = false) =>
  `<button type="button" class="btn btn-sm btn-primary" ${attrs}${disabled ? ' disabled aria-disabled="true" title="Open it and review first, then Approve unlocks"' : ''}>${esc(label).replace(/&#39;/g, "'")}</button>`;
interface OpenAct { label: string; attrs?: string; href?: string }
const openPrimary = (o: OpenAct) => o.href
  ? `<a class="btn btn-sm btn-primary" href="${esc(o.href)}" ${o.attrs ?? ''}>${esc(o.label)}</a>`
  : `<button type="button" class="btn btn-sm btn-primary" ${o.attrs ?? ''}>${esc(o.label)}</button>`;
const openMenuItem = (o: OpenAct) => o.href
  ? `<a role="menuitem" class="menu-act" href="${esc(o.href)}" ${o.attrs ?? ''}>${esc(o.label)}</a>`
  : menuItem(o.attrs ?? '', o.label);
const footBtn = (attrs: string, label: string, primary = false, disabled = false) =>
  `<button type="button" class="btn btn-sm${primary ? ' btn-primary' : ''}" ${attrs}${disabled ? ' disabled aria-disabled="true" title="Open it and review first, then Approve unlocks"' : ''}>${esc(label).replace(/&#39;/g, "'")}</button>`;
/** The approval footer: approve, request changes, copy the draft text. */
export const approvalFooter = (approve: string, changes: string, copy: string, approveDisabled = false) =>
  `<div class="approval-foot">${footBtn(approve, 'Approve', true, approveDisabled)}${footBtn(changes, 'Request changes')}${copyIconBtn(copy, 'Copy draft')}</div>`;
const dayMs = (d: string | null | undefined, now: number) => {
  if (!d) return now;
  const t = Date.parse(`${d}T12:00:00Z`);
  return Number.isFinite(t) ? t : now;
};

/**
 * Every row waiting on Marco, in one list: proposals, agreements, messages,
 * deliverables (deduped to the latest version), draft invoices, handoffs,
 * sync asks and board conflicts. Sorted by money and age (inboxScore), never
 * by type. Snoozed rows carry snoozedUntil and leave the count.
 */
export function inboxItems(
  s: DashboardSnapshot, res: DashboardResponse | null | undefined, showTest: boolean,
  now: number, conflicts: { key: string }[] = [],
): InboxItem[] {
  const jobs = jobsOf(res);
  const ops = res?.ops;
  const reviewed = (key: string) => !!ops?.reviewed?.[key];
  const testProspectKeys = new Set(s.prospects.filter((p) => p.test).map((p) => `prospect:${p.id}`));
  const testJobIds = new Set(jobs.filter((j) => j.job.test === true || (j.job.prospectKey && testProspectKeys.has(j.job.prospectKey))).map((j) => j.job.id));
  const items: InboxItem[] = [];
  const push = (it: Omit<InboxItem, 'snoozedUntil'>) =>
    items.push({ ...it, snoozedUntil: ops?.snoozes?.[it.key] && ops.snoozes[it.key] > now ? ops.snoozes[it.key] : null });

  for (const d of (res?.proposals ?? []).filter((x) => x.status === 'draft' && x.id !== null)) {
    const isSample = testProspectKeys.has(d.prospectKey);
    if (isSample && !showTest) continue;
    const key = `proposal:${d.id}`;
    push({
      key, kind: 'Proposal', title: d.projectName,
      sub: `${d.clientName} · ${sprintLabel(d.sprint)}${isSample ? ' · Sample' : ''}${reviewed(key) ? '' : ' · open to review before approving'}`,
      valueCents: isSample ? 0 : d.priceCents, createdAt: d.createdAt ?? dayMs(d.date, now),
      primary: reviewed(key)
        ? primaryBtn(`data-approve="proposal:${d.id}"`, 'Approve')
        : openPrimary({ label: 'Open and review', href: `#${d.prospectKey}`, attrs: `data-item="${esc(d.prospectKey)}" data-review="${key}"` }),
      footer: approvalFooter(`data-approve="proposal:${d.id}"`, `data-proposal-status="${d.id}:changes-requested"`, `data-copy-draft="proposal:${d.id}"`, !reviewed(key)),
      menu: '', open: { label: 'Open', href: `#${d.prospectKey}`, attrs: `data-item="${esc(d.prospectKey)}" data-review="${key}"` },
    });
  }
  for (const a of pendingAgreements(res)) {
    const isSample = testProspectKeys.has(a.prospectKey);
    if (isSample && !showTest) continue;
    push({
      key: `agreement:${a.id}`, kind: 'Agreement', title: a.client,
      sub: `${agreementInboxSub(a)}${isSample ? ' · Sample' : ''}`,
      valueCents: isSample ? 0 : a.priceCents, createdAt: a.createdAt,
      primary: a.status === 'draft'
        ? primaryBtn(`data-agreement-status="${a.id}:sent"`, 'Log as sent (doesn\'t send)')
        : primaryBtn(`data-agreement-accept="${a.id}" aria-haspopup="dialog"`, 'Record accepted'),
      menu: '', open: a.prospectKey ? { label: 'Open prospect', href: `#${a.prospectKey}`, attrs: `data-item="${esc(a.prospectKey)}"` } : null,
    });
  }
  for (const c of visible(s.communications, showTest)) {
    if (c.status === "Awaiting Marco's approval") {
      push({
        key: `message:comm:${c.id}`, kind: 'Message', title: c.who ?? c.title, sub: `${c.title} · Needs your approval`,
        valueCents: 0, createdAt: dayMs(c.updated, now),
        primary: openPrimary({ label: 'Review', href: `#comm:${c.id}`, attrs: `data-item="comm:${esc(c.id)}"` }),
        footer: approvalFooter(`data-msg-approve="comm:${esc(c.id)}"`, `data-msg-changes="comm:${esc(c.id)}"`, `data-copy-draft="message:comm:${esc(c.id)}"`),
        menu: '', open: { label: 'Open', href: `#comm:${c.id}`, attrs: `data-item="comm:${esc(c.id)}"` },
      });
    } else if (c.status === 'Follow-up required' || c.status === 'Approved') {
      push({
        key: `followup:comm:${c.id}`, kind: c.status === 'Approved' ? 'Approved message' : 'Follow-up needed',
        title: c.who ?? c.title,
        sub: c.status === 'Approved' ? `${c.title} · approved, not sent yet` : c.title,
        valueCents: 0, createdAt: dayMs(c.updated, now),
        primary: openPrimary({ label: 'Open', href: `#comm:${c.id}`, attrs: `data-item="comm:${esc(c.id)}"` }),
        menu: '', open: { label: 'Open', href: `#comm:${c.id}`, attrs: `data-item="comm:${esc(c.id)}"` },
      });
    }
  }
  // Deliverables: one row per job + type + title, latest version wins, older
  // versions named in the row instead of spamming the queue.
  for (const full of jobs) {
    const isSample = testJobIds.has(full.job.id);
    if (isSample && !showTest) continue;
    const groups = new Map<string, Deliverable[]>();
    for (const d of full.deliverables.filter((x) => x.status === 'Draft')) {
      const g = `${d.type}|${d.title.trim().toLowerCase()}`;
      groups.set(g, [...(groups.get(g) ?? []), d]);
    }
    for (const group of groups.values()) {
      const sorted = [...group].sort((a, b) => b.version - a.version || b.createdAt - a.createdAt);
      const d = sorted[0];
      const older = sorted.length - 1;
      push({
        key: `deliverable:${full.job.id}:${d.id}`, kind: 'Deliverable', title: d.title,
        sub: `${full.job.client} · ${d.type} · v${d.version} latest${older ? ` · ${older} older version${older === 1 ? '' : 's'} grouped` : ''} · by ${d.addedBy}${isSample ? ' · Sample' : ''}`,
        valueCents: isSample ? 0 : full.job.priceCents, createdAt: d.createdAt,
        primary: openPrimary({ label: 'Open', attrs: `data-job-open="${full.job.id}" aria-haspopup="dialog"` }),
        footer: approvalFooter(`data-approve="deliverable:${full.job.id}:${d.id}"`, `data-request-changes="${full.job.id}:${d.id}"`, `data-copy-draft="deliverable:${full.job.id}:${d.id}"`),
        menu: menuItem(`data-request-changes="${full.job.id}:${d.id}"`, 'Request changes'),
        open: { label: 'Open', attrs: `data-job-open="${full.job.id}" aria-haspopup="dialog"` },
      });
    }
    for (const h of full.handoffs.filter((x) => x.status === 'Draft')) {
      const key = `handoff:${h.id}`;
      push({
        key, kind: 'Handoff', title: `${full.job.client} handoff`,
        sub: `${h.summary || sprintLabel(full.job.sprint)}${isSample ? ' · Sample' : ''}${reviewed(key) ? '' : ' · open to review before approving'}`,
        valueCents: isSample ? 0 : full.job.priceCents, createdAt: h.createdAt,
        primary: reviewed(key)
          ? primaryBtn(`data-approve="handoff:${h.id}"`, 'Approve')
          : openPrimary({ label: 'Open and review', attrs: `data-job-open="${full.job.id}" data-job-focus="handoff" data-review="${key}" aria-haspopup="dialog"` }),
        footer: approvalFooter(`data-approve="handoff:${h.id}"`, `data-request-handoff="${full.job.id}:${h.id}"`, `data-copy-draft="handoff:${h.id}"`, !reviewed(key)),
        menu: '', open: { label: 'Open', attrs: `data-job-open="${full.job.id}" data-job-focus="handoff" data-review="${key}" aria-haspopup="dialog"` },
      });
    }
  }
  for (const inv of approvalInvoicesOf(res)) {
    const isSample = inv.test === true;
    if (isSample && !showTest) continue;
    push({
      key: `invoice:${inv.id}`, kind: 'Invoice', title: `${inv.number} · ${inv.client}`,
      sub: `${inv.status} · due ${fmtDay(inv.dueDate)}${isSample ? ' · Sample' : ''}`,
      valueCents: isSample ? 0 : inv.amountCents, createdAt: inv.createdAt ?? now,
      primary: /draft/i.test(inv.status) ? primaryBtn(`data-approve="invoice:${inv.id}"`, 'Log as sent (doesn\'t send)') : openPrimary({ label: 'Open', href: `/invoicing#inv-${inv.id}` }),
      footer: `<div class="approval-foot">${copyIconBtn(`data-copy-draft="invoice:${inv.id}"`, 'Copy draft')}</div>`,
      menu: '', open: { label: 'Open', href: `/invoicing#inv-${inv.id}` },
    });
  }
  for (const it of (res?.sync?.open ?? []).filter((x) => x.decision === null)) {
    push({
      key: `sync:${it.id}`, kind: it.kind === 'trip' ? 'Sync held' : 'Sync',
      title: it.kind === 'trip' ? 'A sync would drop data' : 'Data changed, OK to sync?',
      sub: 'Answer here and the next sync posts it',
      valueCents: 0, createdAt: it.at,
      primary: `<button type="button" class="btn btn-sm btn-primary" data-sync="${it.id}" data-decision="ok">${it.kind === 'trip' ? 'Confirm the drop' : 'OK to sync'}</button>`,
      menu: menuItem(`data-sync="${it.id}" data-decision="no"`, it.kind === 'trip' ? 'Keep the old data' : 'Not now'),
      open: null,
    });
  }
  for (const c of conflicts) {
    push({
      key: `conflict:${c.key}`, kind: 'Needs your call', title: 'Board edit conflicts with the brief',
      sub: c.key, valueCents: 0, createdAt: now,
      primary: openPrimary({ label: 'Open conflicts', href: '#work', attrs: 'data-tab-link="work" data-work-board' }),
      menu: '', open: { label: 'Open', href: '#work', attrs: 'data-tab-link="work" data-work-board' },
    });
  }
  // Dedupe by key (a repeated source row never shows twice), then money + age.
  const seen = new Set<string>();
  return items
    .filter((it) => (seen.has(it.key) ? false : (seen.add(it.key), true)))
    .sort((a, b) => inboxScore(b.valueCents, b.createdAt, now) - inboxScore(a.valueCents, a.createdAt, now)
      || a.createdAt - b.createdAt || a.key.localeCompare(b.key));
}

/** The one Today count. The tab badge and the inbox heading both read this. */
export function inboxCount(
  s: DashboardSnapshot, res: DashboardResponse | null | undefined, showTest: boolean,
  now: number, conflicts: { key: string }[] = [],
): number {
  const IGGY_KINDS = new Set(['Message','Approved message','Follow-up needed','Proposal','Agreement']);
  return inboxItems(s, res, showTest, now, conflicts).filter((it) => !it.snoozedUntil && !IGGY_KINDS.has(it.kind)).length;
}

// Marco, Dec 17: snooze lives in the 3-dot popup, never as card buttons.
const snoozeMenu = (it: InboxItem) => it.snoozedUntil
  ? menuItem(`data-unsnooze="${esc(it.key)}"`, 'Unsnooze')
  : menuItem(`data-snooze="${esc(it.key)}:1"`, 'Snooze 1 day') + menuItem(`data-snooze="${esc(it.key)}:7"`, 'Snooze 1 week');
const inboxMenu = (it: InboxItem) => actMenu(
  `More actions for ${it.title}`,
  `${it.open ? openMenuItem(it.open) : ''}${it.menu}${snoozeMenu(it)}`, true);
const inboxTitle = (r: InboxItem) => !r.open
  ? esc(r.title)
  : r.open.href
    ? `<a class="inbox-open" href="${esc(r.open.href)}" ${r.open.attrs ?? ''} aria-label="Open ${esc(r.title)}">${esc(r.title)}</a>`
    : `<button type="button" class="inbox-open" ${r.open.attrs ?? ''} aria-label="Open ${esc(r.title)}">${esc(r.title)}</button>`;

export function approvalInboxHtml(
  s: DashboardSnapshot, res: DashboardResponse | null | undefined, showTest: boolean,
  now: number = Date.now(), conflicts: { key: string }[] = [],
): string {
  const IGGY_KINDS = new Set(['Message','Approved message','Follow-up needed','Proposal','Agreement']);
  const all = inboxItems(s, res, showTest, now, conflicts).filter((it) => !IGGY_KINDS.has(it.kind));
  const live = all.filter((it) => !it.snoozedUntil);
  const snoozed = all.filter((it) => it.snoozedUntil);
  // Primary + 3-dot menu, plus the 3.3 approval footer on approval rows.
  const row = (r: InboxItem) => `<li class="item inbox-item"><p class="item-title">${inboxTitle(r)}</p>
<p class="item-sub">${esc(r.kind)} · ${esc(r.sub)}</p>
<p class="inbox-badges">${r.valueCents ? badge(moneyCents(r.valueCents), 'info') : ''}${badge(ageLabel(r.createdAt, now), ageTone(r.createdAt, now))}${badge(approvalSla(r.createdAt,now).label, approvalSla(r.createdAt,now).state==='breach'?'alert':approvalSla(r.createdAt,now).state==='warn'?'warn':'ok')}${r.snoozedUntil ? badge(`Snoozed until ${fmtTime(r.snoozedUntil)}`, 'plain') : ''}</p>
<div class="item-meta inbox-acts">${r.primary}${inboxMenu(r)}</div>${r.footer ?? ''}</li>`;
  const body = live.length
    ? `<ul class="list inbox-list">${live.map(row).join('')}</ul>`
    : '<p class="empty-line">All clear. Nothing needs Marco right now.</p>';
  const snoozedHtml = snoozed.length
    ? `<details class="inbox-snoozed"><summary>Snoozed (${snoozed.length})</summary><ul class="list inbox-list">${snoozed.map(row).join('')}</ul></details>`
    : '';
  return `<section class="card hero section inbox" aria-labelledby="inbox-h">
<div class="section-head"><h2 id="inbox-h">Needs Marco${live.length ? ` <span class="sr-only">:</span><span class="tab-n warn" aria-live="polite" aria-label="${live.length} waiting">${live.length}</span>` : ''}</h2><span class="aside">${esc(bulkApprovePreview(live.map(r=>({reviewed:!r.sub.includes('open to review'),test:r.sub.includes('Sample'),placeholder:/\[|TODO|placeholder/i.test(r.sub)}))).summary)}</span></div>
${body}${snoozedHtml}
</section>`;
}

// ---------- the job workspace (large drawer dialog; main.ts fills #job-workspace-body) ----------

function phaseStatus(full: JobFull): string {
  const { job } = full;
  const phases = phasesFor(job.sprint);
  const phaseIdx = Math.max(0, phases.indexOf(job.phase));
  // 3.2: the pills ARE the control. The duplicate phase dropdown is gone.
  return `<section class="job-sect phase-sect" aria-labelledby="job-phase-h"><h3 id="job-phase-h">Phase and status</h3>
<ol class="phase-track" aria-label="Job phases. Activate a phase to move the job there.">${phases.map((ph, i) => `<li><button type="button" class="phase-step${i === phaseIdx ? ' is-current' : i < phaseIdx ? ' is-done' : ''}" data-job-phase="${esc(ph)}" data-job-id="${job.id}" aria-pressed="${i === phaseIdx}"${i === phaseIdx ? ' aria-current="step"' : ''}>${esc(ph)}</button></li>`).join('')}</ol>
<div class="field"><span class="field-label">Status</span><div class="status-btns" role="group" aria-label="Job status">${JOB_STATUSES.map((v) => `<button type="button" class="btn btn-sm${v === job.status ? ' btn-primary' : ''}" data-job-act="status:${v}" data-job-id="${job.id}" aria-pressed="${v === job.status}"${v !== job.status && !canTransitionJob(job.status, v) ? ' disabled' : ''}>${v}</button>`).join('')}</div></div>
<div class="row-btns act-row"><button type="button" class="btn btn-sm" data-compose-open="job:${job.id}" aria-haspopup="dialog">Log message</button><button type="button" class="btn btn-sm btn-quiet del-btn" data-job-del="${job.id}">Delete job</button></div>
<p class="note">Phase and status changes log to the timeline without moving the prospect board stage.</p>
</section>`;
}

/** 3.2: the one next action, pinned at the top of the workspace scroll. */
export function nextAction(full: JobFull): { label: string; detail: string; due: string | null; act: string } {
  const jobDue = full.job.dueDate ?? null;
  const blocked = full.tasks.find((t) => t.status === 'blocked');
  if (blocked) return { label: 'Unblock', detail: blocked.title, due: blocked.due ?? jobDue, act: `<a class="btn btn-sm btn-primary" href="#job-tasks-h" data-scroll-to="job-tasks-h">Open checklist</a>` };
  const draft = [...full.deliverables].filter((d) => d.status === 'Draft').sort((a, b) => b.version - a.version)[0];
  if (draft) return { label: 'Approve deliverable', detail: `${draft.type}: ${draft.title} v${draft.version}`, due: jobDue, act: `<button type="button" class="btn btn-sm btn-primary" data-deliv-act="Approved" data-job-id="${full.job.id}" data-deliv-id="${draft.id}">Approve</button>` };
  const handoff = full.handoffs.find((h) => h.status === 'Draft');
  if (handoff) return { label: 'Review handoff', detail: handoff.summary || 'Draft handoff is ready', due: jobDue, act: `<a class="btn btn-sm btn-primary" href="#job-handoff" data-scroll-to="job-handoff">Open handoff</a>` };
  const p = progressOf(full.tasks);
  if (p.next) return { label: p.next.owner === 'Marco' ? 'Your next task' : 'Agent next task', detail: p.next.title, due: p.next.due ?? jobDue, act: `<a class="btn btn-sm btn-primary" href="#job-tasks-h" data-scroll-to="job-tasks-h">Open checklist</a>` };
  const inv = full.invoices.find((i) => !i.deletedAt && /draft/i.test(i.status));
  if (inv) return { label: 'Log invoice as sent', detail: `${inv.number} · ${moneyCents(inv.amountCents, full.job.currency)} draft`, due: jobDue, act: `<a class="btn btn-sm btn-primary" href="/invoicing#inv-${inv.id}">Open invoicing</a>` };
  if (full.job.status !== 'Closed' && full.job.status !== 'Delivered') {
    return { label: 'Generate handoff', detail: 'Checklist is done. Wrap it up for the client.', due: jobDue, act: `<a class="btn btn-sm btn-primary" href="#job-handoff" data-scroll-to="job-handoff">Open handoff</a>` };
  }
  return { label: 'Nothing waiting', detail: 'This job needs nothing from you right now.', due: jobDue, act: '' };
}
/** One line: next action plus its due date, for cards, search and Today. */
export const nextLine = (full: JobFull): string => {
  const n = nextAction(full);
  return `Next: ${n.label} - ${n.detail}${n.due ? ` · due ${fmtDay(n.due)}` : ' · no due date'}`;
};
/** 3.4 polish: count of overdue active jobs and open tasks, shared with the Today start guide. */
export function overdueCount(res: DashboardResponse | null | undefined, now: number, showTest = false): number {
  const today = etToday(now);
  let n = 0;
  for (const full of jobsOf(res)) {
    if (!showTest && full.job.test) continue;
    if (full.job.status === 'Closed' || full.job.status === 'Delivered') continue;
    if (isOverdueDay(full.job.dueDate, today)) n++;
    for (const t of full.tasks) if (t.status !== 'done' && isOverdueDay(t.due, today)) n++;
  }
  return n;
}
/** 3.3: Today overdue jobs and tasks, deep-linking to the workspace. */
export function overdueHtml(res: DashboardResponse | null | undefined, now: number, showTest = false): string {
  const today = etToday(now);
  const rows: string[] = [];
  for (const full of jobsOf(res)) {
    if (!showTest && full.job.test) continue;
    if (full.job.status === 'Closed' || full.job.status === 'Delivered') continue;
    const n = nextAction(full);
    if (isOverdueDay(full.job.dueDate, today)) {
      rows.push(`<li class="item"><p class="item-title"><button type="button" class="inbox-open" data-job-open="${full.job.id}" aria-haspopup="dialog">${esc(full.job.client)} job overdue</button></p><p class="item-sub">${esc(nextLine(full))}</p><p class="inbox-badges">${badge(`Due ${fmtDay(full.job.dueDate)}`, 'alert')}</p></li>`);
    }
    for (const t of full.tasks.filter((x) => x.status !== 'done' && isOverdueDay(x.due, today))) {
      rows.push(`<li class="item"><p class="item-title"><button type="button" class="inbox-open" data-job-open="${full.job.id}" aria-haspopup="dialog">${esc(t.title)}</button></p><p class="item-sub">${esc(full.job.client)} · ${esc(t.owner)} · ${esc(nextLine(full))}</p><p class="inbox-badges">${badge(`Due ${fmtDay(t.due)}`, 'alert')}${t.status === 'blocked' ? badge('Blocked', 'alert') : ''}</p></li>`);
    }
    void n;
  }
  if (!rows.length) return '';
  return `<section class="card section" aria-labelledby="overdue-h"><div class="section-head"><h2 id="overdue-h">Overdue <span class="tab-n warn">${rows.length}</span></h2><span class="aside">Jobs and tasks past their due date.</span></div><ul class="list">${rows.join('')}</ul></section>`;
}

const fold = (label: string, body: string, open = false) =>
  `<details class="job-fold"${open ? ' open' : ''}><summary>${esc(label)}</summary>${body}</details>`;

function expectations(full: JobFull): string {
  const { job } = full;
  const ex = timelineExpectation(job.sprint);
  const today = etToday(Date.now());
  const col = (title: string, rows: string[]) => `<div class="expect-col"><h4>${title}</h4><ul>${rows.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  return `<section class="job-sect" aria-labelledby="job-expect-h"><h3 id="job-expect-h">Timeline and expectations</h3>
<p class="note"><strong>${esc(ex.rangeLabel)}</strong>${job.sprint === 'marketing' ? ' (internal/unconfirmed)' : ex.estimate ? ' (estimate)' : ' (v5.4)'} · ${esc(fmtDay(job.startDate))} to ${esc(fmtDay(job.dueDate))}${isOverdueDay(job.dueDate, today) && job.status !== 'Delivered' && job.status !== 'Closed' ? ' ' + badge('Overdue', 'alert') : ''}.</p>
<div class="expect-grid">${col('Client gets', ex.clientGets)}${col('Marco approves', ex.marcoApproves)}${col('Agent does', ex.agentDoes)}</div>
<h4 class="task-group">Deliverable due dates</h4>
<ul class="timeline">${ex.deliverables.map((d) => { const due = addDays(job.startDate, d.dueOffsetDays); const have = full.deliverables.some((x) => x.type === d.type && x.status !== 'Draft'); return `<li class="timeline-row"><span class="timeline-what">${esc(d.type)}${have ? ' ' + badge('In vault', 'ok') : ''}</span><span class="timeline-meta">Due ${esc(fmtDay(due))}${!have && isOverdueDay(due, today) ? ' ' + badge('Overdue', 'alert') : ''}</span></li>`; }).join('')}</ul>
</section>`;
}

function ga4Card(full: JobFull): string {
  const { job } = full;
  const g = job.ga4;
  const done = g.events.filter((e) => e.done).length;
  return `<section class="job-sect" aria-labelledby="job-ga4-h"><h3 id="job-ga4-h">GA4 ${badge(g.connected ? 'Connected (confirmed)' : 'Not connected', g.connected ? 'ok' : 'warn')}</h3>
<p class="note">Stores measurement ID only (no live GA4 data)—mark connected after verifying in <a href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer">Google Analytics</a>.</p>
<form class="job-form job-form-stack" data-job-form="ga4" data-job-id="${job.id}" novalidate>
<div class="job-form-grid">
<label class="field"><span>Measurement ID</span><input name="measurementId" type="text" maxlength="24" placeholder="G-XXXXXXXXXX" value="${esc(g.measurementId ?? '')}" autocomplete="off" /></label>
<label class="switch job-override"><input type="checkbox" name="connected"${g.connected ? ' checked' : ''} /> <span>Connected, confirmed by Marco</span></label>
</div>
<h4 class="task-group">3 conversion events (${done}/3 verified)</h4>
${g.events.map((e, i) => `<div class="ga4-event"><label class="field grow"><span>Event ${i + 1}</span><input name="event${i}" type="text" maxlength="40" value="${esc(e.name)}" /></label><label class="switch job-override"><input type="checkbox" name="eventDone${i}"${e.done ? ' checked' : ''} /> <span>Verified</span></label></div>`).join('')}
<button type="submit" class="btn btn-sm btn-primary job-form-go">Save GA4 settings</button>
<p class="form-err job-form-err" role="alert"></p>
</form></section>`;
}

function moneyChain(full: JobFull): string {
  const cur = full.job.currency;
  const split = splitCents(full.job.priceCents);
  const sampleTag = full.job.test ? '<span class="badge test">Sample</span>' : '';
  const hasUncreated = (['deposit', 'final'] as const).some(
    (k) => !full.invoices.some((i) => i.kind === k && !i.deletedAt && !/void/i.test(i.status)),
  );
  const row = (kind: 'deposit' | 'final', label: string) => {
    const inv = full.invoices.find((i) => i.kind === kind && !i.deletedAt && !/void/i.test(i.status));
    const voided = !inv ? full.invoices.find((i) => i.kind === kind && (!!i.deletedAt || /void/i.test(i.status))) : undefined;
    const halfCents = kind === 'deposit' ? split.deposit : split.final;
    return `<li class="money-row"><span class="money-kind">${label}</span>${inv
      ? `<span class="money-inv">${esc(inv.number)} · ${moneyCents(inv.amountCents, cur)}</span>${badge(inv.status, /paid/i.test(inv.status) ? 'ok' : /sent/i.test(inv.status) ? 'info' : 'warn')}${sampleTag}<a class="btn btn-sm" href="/invoicing#inv-${inv.id}">Open in Invoicing</a>`
      : voided
        ? `<span class="money-inv">${esc(voided.number)} · ${moneyCents(voided.amountCents, cur)}</span>${badge(voided.deletedAt ? 'Deleted' : 'Void', 'plain')}${sampleTag}<button type="button" class="btn btn-sm" data-job-act="reissue:${kind}" data-job-id="${full.job.id}">Re-issue ${label.toLowerCase()} invoice</button>`
        : `<span class="money-inv note">Not created yet · ${moneyCents(halfCents, cur)}</span><button type="button" class="btn btn-sm" data-job-act="invoice:${kind}" data-job-id="${full.job.id}">Create ${label.toLowerCase()} invoice</button>`}</li>`;
  };
  const asyncField = hasUncreated
    ? `<label class="field"><span>Async / delivery note for invoice <span class="hint">optional, saved on job and draft</span></span><textarea id="job-invoice-async-note" name="invoiceAsyncNote" rows="2" maxlength="500" placeholder="Reply window, handoff cadence…">${esc(full.job.asyncNote ?? '')}</textarea></label>`
    : '';
  return `<section class="job-sect" aria-labelledby="job-money-h"><h3 id="job-money-h">Money</h3>
<p class="note">${full.job.test ? `${esc(jobPriceLabel(full.job))} — excluded from revenue, insights, scorecards and ready-to-invoice ($0 contribution).` : `${esc(moneyCents(full.job.priceCents, cur))} total, 50% upfront and 50% on delivery via Stripe Invoicing.`}</p>
${asyncField}
<ul class="money-list">${row('deposit', 'Deposit')}${row('final', 'Final')}</ul></section>`;
}

function taskRow(jobId: number, t: JobTask): string {
  const opts = (Object.keys(TASK_LABEL) as JobTask['status'][]).map((v) =>
    `<option value="${v}"${v === t.status ? ' selected' : ''}>${TASK_LABEL[v]}</option>`).join('');
  return `<li class="task-row${t.status === 'done' ? ' is-done' : ''}">
<label class="task-check"><input type="checkbox" data-job-task-done="${jobId}:${t.id}"${t.status === 'done' ? ' checked' : ''} aria-label="Mark done: ${esc(t.title)}" /></label>
<div class="task-main"><p class="task-title">${esc(t.title)}</p>
<p class="task-sub">${badge(t.owner, t.owner === 'Marco' ? 'info' : 'plain')}${t.due ? `<span>Due ${esc(fmtDay(t.due))}</span>` : ''}${t.status !== 'done' && isOverdueDay(t.due, etToday(Date.now())) ? badge('Overdue', 'alert') : ''}${t.note ? `<span class="task-note">${esc(t.note)}</span>` : ''}</p></div>
<label class="task-status"><span class="sr-only">Status for ${esc(t.title)}</span><select data-job-task-status="${jobId}:${t.id}">${opts}</select></label>
</li>`;
}

function checklist(full: JobFull): string {
  const order: JobTask['status'][] = ['doing', 'blocked', 'todo', 'done'];
  const groups = order.map((status) => {
    const rows = full.tasks.filter((t) => t.status === status).sort((a, b) => a.sort - b.sort);
    return rows.length ? `<h4 class="task-group">${TASK_LABEL[status]} <span class="tab-n">${rows.length}</span></h4><ul class="task-list">${rows.map((t) => taskRow(full.job.id, t)).join('')}</ul>` : '';
  }).join('');
  const p = progressOf(full.tasks);
  return `<section class="job-sect" aria-labelledby="job-tasks-h"><h3 id="job-tasks-h">Checklist <span class="tab-n">${p.done}/${p.total}</span></h3>
${groups || '<p class="note">No tasks yet. Add the first one below.</p>'}
<form class="job-form" data-job-form="task" data-job-id="${full.job.id}" novalidate>
<label class="field grow"><span>New task</span><input name="title" type="text" maxlength="160" required placeholder="What needs doing" /></label>
<label class="field"><span>Owner</span><select name="owner"><option>Marco</option><option>Agent</option></select></label>
<label class="field"><span>Due <span class="hint">optional</span></span><input name="due" type="date" /></label>
<button type="submit" class="btn btn-sm btn-primary job-form-go">Add task</button>
<p class="form-err job-form-err" role="alert"></p>
</form></section>`;
}

function deliverableRow(jobId: number, d: Deliverable): string {
  const items = [
    canTransitionDeliverable(d.status, 'Approved') ? menuItem(`data-deliv-act="Approved" data-job-id="${jobId}" data-deliv-id="${d.id}"`, 'Approve') : '',
    // Approved -> Draft is the model's request-changes. A Draft cannot go back to Draft,
    // so requesting changes there adds a revision task for the agent instead (main.ts).
    d.status === 'Draft' ? menuItem(`data-request-changes="${jobId}:${d.id}"`, 'Request changes') : '',
    canTransitionDeliverable(d.status, 'Draft') ? menuItem(`data-deliv-act="Draft" data-job-id="${jobId}" data-deliv-id="${d.id}"`, 'Request changes') : '',
    canTransitionDeliverable(d.status, 'Delivered') ? menuItem(`data-deliv-act="Delivered" data-job-id="${jobId}" data-deliv-id="${d.id}"`, 'Mark delivered') : '',
  ].join('');
  const link = d.url && /^https:\/\//i.test(d.url)
    ? `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Open link</a>`
    : d.url ? esc(d.url) : '';
  return `<li class="vault-row"><div class="vault-main"><p class="vault-title">${esc(d.title)} ${badge(d.status, DELIV_TONE[d.status])}</p>
<p class="vault-sub">${esc(d.type)} · v${d.version} · by ${esc(d.addedBy)} · ${esc(fmtTime(d.createdAt))}${link ? ` · ${link}` : ''}</p>
${d.content ? `<p class="vault-content">${esc(d.content)}</p>` : ''}${d.status === 'Draft' ? approvalFooter(`data-deliv-act="Approved" data-job-id="${jobId}" data-deliv-id="${d.id}"`, `data-request-changes="${jobId}:${d.id}"`, `data-copy-draft="deliverable:${jobId}:${d.id}"`) : ''}</div>${items ? actMenu(`Actions for ${d.title}`, items) : ''}</li>`;
}

function vault(full: JobFull): string {
  const missing = missingDeliverables(full.job.sprint, full.deliverables);
  const required = requiredDeliverables(full.job.sprint);
  const types = [...required, ...DELIVERABLE_TYPES.filter((t) => !required.includes(t))];
  return `<section class="job-sect" aria-labelledby="job-vault-h"><h3 id="job-vault-h">Deliverables</h3>
${missing.length ? `<p class="note">Still missing for this sprint: ${missing.map(esc).join(', ')}.</p>` : '<p class="note">Every deliverable for this sprint is in the vault.</p>'}
${full.deliverables.length ? `<ul class="vault-list">${[...full.deliverables].sort((a, b) => b.createdAt - a.createdAt).map((d) => deliverableRow(full.job.id, d)).join('')}</ul>` : '<p class="note">Nothing added yet.</p>'}
<form class="job-form job-form-stack" data-job-form="deliverable" data-job-id="${full.job.id}" novalidate>
<div class="job-form-grid">
<label class="field"><span>Type</span><select name="type">${types.map((t) => `<option value="${esc(t)}">${esc(t)}${required.includes(t) ? ' (required)' : ''}</option>`).join('')}</select></label>
<label class="field"><span>Title</span><input name="title" type="text" maxlength="160" required placeholder="What this is" /></label>
<label class="field"><span>Version <span class="hint">blank = next</span></span><input name="version" type="number" min="1" max="10000" inputmode="numeric" placeholder="Auto" /></label>
</div>
<label class="field"><span>Link <span class="hint">optional, https</span></span><input name="url" type="url" inputmode="url" placeholder="https://…" /></label>
<label class="field"><span>Or paste the text <span class="hint">optional</span></span><textarea name="content" rows="3" maxlength="10000" placeholder="Findings, copy, notes…"></textarea></label>
<p class="note">Links and text only in v1—host files elsewhere and paste an https link.</p>
<button type="submit" class="btn btn-sm btn-primary job-form-go">Add deliverable</button>
<p class="form-err job-form-err" role="alert"></p>
</form></section>`;
}

function handoffRow(jobId: number, h: Handoff): string {
  return `<li class="vault-row"><div class="vault-main">
<p class="vault-title">Handoff ${badge(h.status, HANDOFF_TONE[h.status])}<span class="vault-sub"> ${esc(fmtTime(h.createdAt))}${h.override ? ' · generated with override' : ''}</span></p>
${h.summary ? `<p class="vault-content">${esc(h.summary)}</p>` : ''}
${h.nextSteps ? `<p class="vault-sub">Next steps: ${esc(h.nextSteps)}</p>` : ''}
${h.missing.length ? `<p class="job-blocked">${badge('Missing at generation', 'warn')} ${h.missing.map(esc).join(', ')}</p>` : ''}
<div class="row-btns act-row">
<a class="btn btn-sm" href="/api/dashboard/handoff/${h.id}/download" download>Download</a>
${h.status === 'Draft' ? approvalFooter(`data-handoff-act="Approved" data-handoff-id="${h.id}"`, `data-request-handoff="${jobId}:${h.id}"`, `data-copy-draft="handoff:${h.id}"`) : ''}
${h.status === 'Approved' ? primaryBtn(`data-handoff-act="Sent" data-handoff-id="${h.id}"`, 'Log as sent (doesn\'t send)') : ''}
</div></div></li>`;
}

function handoffs(full: JobFull): string {
  const missing = missingDeliverables(full.job.sprint, full.deliverables);
  const openTasks = openTasksForCompletion(full.tasks, 'Delivered');
  const gateText = [
    missing.length ? `missing deliverables (${missing.join(', ')})` : '',
    openTasks.length ? `${openTasks.length} open ${openTasks.length === 1 ? 'task' : 'tasks'}` : '',
  ].filter(Boolean).join(' and ');
  return `<section class="job-sect" id="job-handoff" aria-labelledby="job-handoff-h"><h3 id="job-handoff-h">Handoff</h3>
${gateText ? `<p class="job-blocked" data-handoff-missing>${badge('Handoff blocked', 'warn')} ${esc(gateText)}—complete them or tick override below.</p>` : '<p class="note">All deliverables and checklist tasks are ready for handoff.</p>'}
<form class="job-form job-form-stack" data-job-form="handoff" data-job-id="${full.job.id}" novalidate>
<p class="autofill-banner"><span class="autofill-mark">Auto-filled</span><span>${esc(autofillHandoff(full).summary ?? 'Pre-filled from job record (edit optional).')}</span></p>
<label class="field"><span>Summary</span><textarea name="summary" rows="3" maxlength="2000">${esc(autofillHandoff(full).values.summary)}</textarea></label>
<label class="field"><span>Next steps</span><textarea name="nextSteps" rows="2" maxlength="2000">${esc(autofillHandoff(full).values.nextSteps)}</textarea></label>
<label class="switch job-override"><input type="checkbox" name="override" /> <span>Override missing deliverables or open tasks and generate the handoff anyway.</span></label>
<button type="submit" class="btn btn-sm btn-primary job-form-go">Generate handoff</button>
<p class="form-err job-form-err" role="alert"></p>
</form>
${full.handoffs.length ? `<ul class="vault-list">${[...full.handoffs].sort((a, b) => b.createdAt - a.createdAt).map((h) => handoffRow(full.job.id, h)).join('')}</ul>` : '<p class="note">No handoff generated yet.</p>'}
</section>`;
}

function timeline(full: JobFull): string {
  const events = [...full.events].sort((a, b) => b.at - a.at);
  return `<section class="job-sect" aria-labelledby="job-timeline-h"><h3 id="job-timeline-h">Client timeline</h3>
${events.length ? `<ul class="timeline">${events.map((e) => `<li class="timeline-row"><span class="timeline-what">${esc(e.label)}</span><span class="timeline-meta">${esc(e.actor)} · ${esc(fmtTime(e.at))}</span></li>`).join('')}</ul>` : '<p class="note">Job, invoice, deliverable and handoff changes will appear here.</p>'}
</section>`;
}

export function jobWorkspaceHtml(full: JobFull, backLabel: string | null = null): string {
  const { job } = full;
  const p = progressOf(full.tasks);
  const openSprint = openTasksForCompletion(full.tasks, job.status === 'Closed' ? 'Closed' : 'Delivered').length;
  const next = nextAction(full);
  const crumb = backLabel ? `<button type="button" class="drawer-back" data-drawer-back>← Back to ${esc(backLabel)}</button>` : '';
  return `<header class="drawer-head job-ws-head">
<div class="drawer-titles">${crumb}<p class="drawer-kind">Job workspace${job.test ? ' · Sample' : ''}</p><h2 id="job-ws-title" tabindex="-1">${esc(job.client)}</h2>
<p class="job-meta">${esc(sprintLabel(job.sprint))} \u00b7 ${esc(jobPriceLabel(job))}${job.country && !/^(united states|usa|us)$/i.test(job.country.trim()) ? ` \u00b7 ${esc(job.country)}${job.timezone && job.timezone !== 'America/New_York' ? ` (${esc(job.timezone)})` : ''}` : ''} \u00b7 ${esc(fmtDay(job.startDate))}${job.dueDate ? ` to ${esc(fmtDay(job.dueDate))}` : ''}</p></div>
<span class="drawer-head-acts"><button type="button" class="btn icon" data-close aria-label="Close workspace"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></span>
</header>
<div class="drawer-scroll job-ws-scroll">
<div class="job-next-pin" aria-label="Next action"><div class="job-next-pin-main"><p class="job-next-pin-label">Next: ${esc(next.label)}</p><p class="job-next-pin-detail">${esc(next.detail)}${next.due ? ` · due ${esc(fmtDay(next.due))}` : ' · no due date'}${next.due && isOverdueDay(next.due, etToday(Date.now())) ? ' ' + badge('Overdue', 'alert') : ''}</p></div>${next.act}</div>
<div class="job-ws-top">
<div class="job-progress grow">${progressBar(p, `Progress for ${job.client}`)}<span class="job-pct">${p.percent}% · ${p.done}/${p.total} tasks</span></div>
${job.test ? '<span class="badge test">Sample</span>' : ''}${badge(job.phase, 'info')}${badge(job.status, JOB_TONE[job.status])}${(job.status === 'Delivered' || job.status === 'Closed') && openSprint > 0 ? badge(`${openSprint} open`, 'warn') : ''}
</div>
${phaseStatus(full)}
${checklist(full)}
${vault(full)}
${moneyChain(full)}
${handoffs(full)}
${fold('Agreement', agreementCardHtml(full))}
${fold('Timeline and expectations', expectations(full))}
${fold('GA4 setup', ga4Card(full))}
${fold('Client timeline', timeline(full))}
</div>`;
}
