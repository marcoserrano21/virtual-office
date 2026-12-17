// 3.1: Jobs. Pure HTML builders like view.ts (node can test them); every value goes
// through esc(). main.ts wires the clicks and forms:
//   [data-job-open] workspace, [data-job-new] manual create, [data-job-act] card menu,
//   [data-job-form] add task / deliverable / handoff, [data-approve] Today inbox.
// Types and the two pure helpers come from ../job (the backend contract); the dashboard
// response gains jobs + approvalInvoices there too, read defensively until it lands.
import {
  DELIVERABLE_TYPES, JOB_STATUSES, canTransitionDeliverable, canTransitionJob, isOverdueDay,
  jobProgress, missingDeliverables, phasesFor, requiredDeliverables, timelineExpectation,
  type ApprovalInvoice, type Deliverable, type Handoff, type Job, type JobFull, type JobTask,
} from '../job';
import { addDays, etToday } from '../proposal';
import type { DashboardResponse, DashboardSnapshot } from '../dashboard-model';
import { JOB_SPRINT_NAMES } from '../job';
import { badge, esc, fmtDay, fmtTime, visible, type Tone } from './view';
import { agreementCardHtml, agreementInboxSub, pendingAgreements } from './agreement-view';

export const jobsOf = (res: DashboardResponse | null | undefined): JobFull[] => res?.jobs ?? [];
export const approvalInvoicesOf = (res: DashboardResponse | null | undefined): ApprovalInvoice[] => res?.approvalInvoices ?? [];

export const sprintLabel = (s: Job['sprint']) => JOB_SPRINT_NAMES[s] ?? s;
export const moneyCents = (c: number) => `$${(c / 100).toLocaleString('en-US', { maximumFractionDigits: c % 100 ? 2 : 0 })}`;

const JOB_TONE: Record<Job['status'], Tone> = { Active: 'ok', Blocked: 'alert', QA: 'warn', Delivered: 'info', Closed: 'plain' };
const DELIV_TONE: Record<Deliverable['status'], Tone> = { Draft: 'warn', Approved: 'ok', Delivered: 'info' };
const HANDOFF_TONE: Record<Handoff['status'], Tone> = { Draft: 'warn', Approved: 'ok', Sent: 'info' };
const TASK_LABEL: Record<JobTask['status'], string> = { todo: 'To do', doing: 'Doing', blocked: 'Blocked', done: 'Done' };

const dots = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
/** The one 3-dot menu (same <details> pattern as proposal drafts). down: opens below the button. */
const actMenu = (label: string, items: string, down = false) =>
  `<details class="act-menu"><summary class="btn icon kmenu" aria-label="${esc(label)}" title="${esc(label)}">${dots}</summary><div class="act-menu-pop${down ? ' down' : ''}">${items}</div></details>`;
const menuItem = (attrs: string, label: string, danger = false) =>
  `<button type="button" class="menu-act${danger ? ' del-btn' : ''}" ${attrs}>${esc(label)}</button>`;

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
  const menu = [
    canTransitionJob(job.status, 'QA') ? menuItem(`data-job-act="status:QA" data-job-id="${id}"`, 'Mark QA') : '',
    canTransitionJob(job.status, 'Delivered') ? menuItem(`data-job-act="status:Delivered" data-job-id="${id}"`, 'Mark delivered') : '',
    menuItem(`data-job-act="invoice:deposit" data-job-id="${id}"`, 'Create deposit invoice'),
    menuItem(`data-job-act="invoice:final" data-job-id="${id}"`, 'Create final invoice'),
    menuItem(`data-job-act="handoff" data-job-id="${id}"`, 'Generate handoff'),
    canTransitionJob(job.status, 'Closed') ? menuItem(`data-job-act="status:Closed" data-job-id="${id}"`, 'Close job', true) : '',
  ].join('');
  return `<li class="card job-card">
<div class="job-card-head"><button type="button" class="job-open" data-job-open="${id}" aria-haspopup="dialog" aria-label="Open workspace for ${esc(job.client)}"><span class="kname">${esc(job.client)}</span></button>${actMenu(`Actions for ${job.client}`, menu, true)}</div>
<p class="job-meta">${esc(sprintLabel(job.sprint))} · ${moneyCents(job.priceCents)}${job.dueDate ? ` · Due ${esc(fmtDay(job.dueDate))}` : ''}</p>
<div class="job-progress">${progressBar(p, `Progress for ${job.client}`)}<span class="job-pct">${p.percent}%</span></div>
<p class="job-next">${p.next ? `<span class="job-next-l">Next</span> ${esc(p.next.title)}` : p.total ? 'All tasks done.' : 'No tasks yet. Open the workspace to add the checklist.'}</p>
${p.blocked ? `<p class="job-blocked">${badge(`${p.blocked} blocked`, 'alert')}${p.blockedTitle ? ` ${esc(p.blockedTitle)}` : ''}</p>` : ''}
<p class="job-card-foot">${badge(job.phase, 'info')}${badge(job.status, JOB_TONE[job.status])}${isOverdueDay(job.dueDate, etToday(Date.now())) && job.status !== 'Delivered' && job.status !== 'Closed' ? badge('Overdue', 'alert') : ''}<span class="job-count">${p.done}/${p.total} tasks</span></p>
</li>`;
}

export function jobsSectionHtml(res: DashboardResponse | null | undefined): string {
  const jobs = jobsOf(res);
  const open = jobs.filter((j) => j.job.status !== 'Closed');
  const closed = jobs.filter((j) => j.job.status === 'Closed');
  const sorted = [...open, ...closed];
  const body = sorted.length
    ? `<ul class="job-grid">${sorted.map(jobCard).join('')}</ul>`
    : `<div class="card empty"><p class="empty-title">No jobs yet</p><p>When a proposal is approved, create the job from the proposal in the prospect drawer, or start one by hand. The job holds the checklist, deliverables, invoices and handoff in one place.</p></div>`;
  return `<section class="section jobs" aria-labelledby="jobs-h">
<div class="section-head"><h2 id="jobs-h">Jobs${jobs.length ? ` <span class="tab-n">${open.length} open</span>` : ''}</h2><button type="button" class="btn btn-sm btn-primary" data-job-new aria-haspopup="dialog">New job</button></div>
${body}
</section>`;
}

// ---------- Today: the approval inbox ----------

interface InboxRow { kind: string; title: string; sub: string; primary: string; open: string }
const primaryBtn = (attrs: string, label: string) => `<button type="button" class="btn btn-sm btn-primary" ${attrs}>${esc(label)}</button>`;
const openBtn = (attrs: string, label = 'Open') => `<button type="button" class="btn btn-sm" ${attrs}>${esc(label)}</button>`;

function inboxGroups(s: DashboardSnapshot, res: DashboardResponse | null | undefined, showTest: boolean): { label: string; rows: InboxRow[] }[] {
  const jobs = jobsOf(res);
  const proposals: InboxRow[] = (res?.proposals ?? []).filter((d) => d.status === 'draft' && d.id !== null).map((d) => ({
    kind: 'Proposal',
    title: d.projectName,
    sub: `${d.clientName} · ${sprintLabel(d.sprint)} · ${moneyCents(d.priceCents)}`,
    primary: primaryBtn(`data-approve="proposal:${d.id}"`, 'Approve'),
    open: `<a class="btn btn-sm" href="#${esc(d.prospectKey)}" data-item="${esc(d.prospectKey)}">Open</a>`,
  }));
  const agreements: InboxRow[] = pendingAgreements(res).map((a) => ({
    kind: 'Agreement',
    title: a.client,
    sub: agreementInboxSub(a),
    // Draft waits on Marco to send it; sent waits on him recording the acceptance.
    primary: a.status === 'draft'
      ? primaryBtn(`data-agreement-status="${a.id}:sent"`, 'Mark sent')
      : primaryBtn(`data-agreement-accept="${a.id}" aria-haspopup="dialog"`, 'Record accepted'),
    open: a.prospectKey ? `<a class="btn btn-sm" href="#${esc(a.prospectKey)}" data-item="${esc(a.prospectKey)}">Open prospect</a>` : '',
  }));
  const messages: InboxRow[] = visible(s.communications, showTest).filter((c) => c.status === "Awaiting Marco's approval").map((c) => ({
    kind: 'Message',
    title: c.who ?? c.title,
    sub: c.title,
    // Approving a message is not sending it, and there is no approve endpoint: review in the drawer.
    primary: '',
    open: `<a class="btn btn-sm btn-primary" href="#comm:${esc(c.id)}" data-item="comm:${esc(c.id)}">Review</a>`,
  }));
  const deliverables: InboxRow[] = jobs.flatMap((full) => full.deliverables.filter((d) => d.status === 'Draft').map((d) => ({
    kind: 'Deliverable',
    title: d.title,
    sub: `${full.job.client} · ${d.type} · v${d.version} · by ${d.addedBy}`,
    primary: `${primaryBtn(`data-approve="deliverable:${full.job.id}:${d.id}"`, 'Approve')}<button type="button" class="btn btn-sm" data-request-changes="${full.job.id}:${d.id}">Request changes</button>`,
    open: openBtn(`data-job-open="${full.job.id}" aria-haspopup="dialog"`),
  })));
  const invoices: InboxRow[] = approvalInvoicesOf(res).map((inv) => ({
    kind: 'Invoice',
    title: `${inv.number} · ${inv.client}`,
    sub: `${moneyCents(inv.amountCents)} · ${inv.status}`,
    // The invoicing primary for a draft is Mark sent (bookkeeping, nothing is emailed).
    primary: /draft/i.test(inv.status) ? primaryBtn(`data-approve="invoice:${inv.id}"`, 'Mark sent') : '',
    open: '<a class="btn btn-sm" href="/invoicing">Open</a>',
  }));
  const handoffs: InboxRow[] = jobs.flatMap((full) => full.handoffs.filter((h) => h.status === 'Draft').map((h) => ({
    kind: 'Handoff',
    title: `${full.job.client} handoff`,
    sub: h.summary || sprintLabel(full.job.sprint),
    primary: primaryBtn(`data-approve="handoff:${h.id}"`, 'Approve'),
    open: openBtn(`data-job-open="${full.job.id}" data-job-focus="handoff" aria-haspopup="dialog"`),
  })));
  return [
    { label: 'Proposal drafts', rows: proposals },
    { label: 'Agreements pending', rows: agreements },
    { label: 'Messages waiting on you', rows: messages },
    { label: 'Deliverables to approve', rows: deliverables },
    { label: 'Draft invoices', rows: invoices },
    { label: 'Handoffs ready', rows: handoffs },
  ].filter((g) => g.rows.length);
}

/** Extra Today count beyond the awaiting messages Needs you already counts. */
export function approvalExtraCount(s: DashboardSnapshot, res: DashboardResponse | null | undefined, showTest: boolean): number {
  return inboxGroups(s, res, showTest)
    .filter((g) => g.label !== 'Messages waiting on you')
    .reduce((n, g) => n + g.rows.length, 0);
}

export function approvalInboxHtml(s: DashboardSnapshot, res: DashboardResponse | null | undefined, showTest: boolean): string {
  const groups = inboxGroups(s, res, showTest);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const body = total
    ? groups.map((g) => `<h3 class="inbox-group">${esc(g.label)} <span class="tab-n">${g.rows.length}</span></h3><ul class="list inbox-list">${g.rows.map((r) => `<li class="item inbox-item"><p class="item-title">${esc(r.title)}</p><p class="item-sub">${esc(r.kind)} · ${esc(r.sub)}</p><div class="item-meta inbox-acts">${r.primary}${r.open}</div></li>`).join('')}</ul>`).join('')
    : '<div class="empty"><p class="empty-title">All clear</p><p>Nothing is waiting on your approval: no proposal drafts, agreements, messages, deliverables, draft invoices or handoffs.</p></div>';
  return `<section class="card hero section inbox" aria-labelledby="inbox-h">
<div class="section-head"><h2 id="inbox-h">Approval inbox${total ? ` <span class="sr-only">:</span><span class="tab-n warn">${total}</span>` : ''}</h2></div>
${body}
</section>`;
}

// ---------- the job workspace (large drawer dialog; main.ts fills #job-workspace-body) ----------

function phaseStatus(full: JobFull): string {
  const { job } = full;
  const phases = phasesFor(job.sprint);
  const phaseIdx = Math.max(0, phases.indexOf(job.phase));
  return `<section class="job-sect phase-sect" aria-labelledby="job-phase-h"><h3 id="job-phase-h">Phase and status</h3>
<p class="note">Phase is where the work is. Status is whether it can move. Changes log to the timeline; the agent read updates right away.</p>
<ol class="phase-track" aria-label="Job phases">${phases.map((ph, i) => `<li class="phase-step${i === phaseIdx ? ' is-current' : i < phaseIdx ? ' is-done' : ''}"${i === phaseIdx ? ' aria-current="step"' : ''}>${esc(ph)}</li>`).join('')}</ol>
<div class="phase-controls">
<label class="field grow"><span>Current phase</span><select data-job-phase-select data-job-id="${job.id}">${phases.map((ph) => `<option${ph === job.phase ? ' selected' : ''}>${esc(ph)}</option>`).join('')}</select></label>
<div class="field"><span>Status</span><div class="status-btns" role="group" aria-label="Job status">${JOB_STATUSES.map((v) => `<button type="button" class="btn btn-sm${v === job.status ? ' btn-primary' : ''}" data-job-act="status:${v}" data-job-id="${job.id}" aria-pressed="${v === job.status}"${v !== job.status && !canTransitionJob(job.status, v) ? ' disabled' : ''}>${v}</button>`).join('')}</div></div>
</div>
<p class="note">Prospect stage sync: the board stage does not auto-move with phase, so outreach history stays honest. Job phase is the source of truth for work in progress.</p>
</section>`;
}

function expectations(full: JobFull): string {
  const { job } = full;
  const ex = timelineExpectation(job.sprint);
  const today = etToday(Date.now());
  const col = (title: string, rows: string[]) => `<div class="expect-col"><h4>${title}</h4><ul>${rows.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  return `<section class="job-sect" aria-labelledby="job-expect-h"><h3 id="job-expect-h">Timeline and expectations</h3>
<p class="note"><strong>${esc(ex.rangeLabel)}</strong>${ex.estimate ? ' - estimate, confirm at kickoff.' : ' - v5.1 timeline.'} Start ${esc(fmtDay(job.startDate))}, due ${esc(fmtDay(job.dueDate))}${isOverdueDay(job.dueDate, today) && job.status !== 'Delivered' && job.status !== 'Closed' ? ' ' + badge('Overdue', 'alert') : ''}. Task dues seed from start.</p>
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
<p class="note">Measurement ID only, no secrets, no live GA4 data shown or faked. Mark connected only after confirming in <a href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer">Google Analytics</a>.</p>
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
  const row = (kind: 'deposit' | 'final', label: string) => {
    const inv = full.invoices.find((i) => i.kind === kind && !/void/i.test(i.status));
    return `<li class="money-row"><span class="money-kind">${label}</span>${inv
      ? `<span class="money-inv">${esc(inv.number)} · ${moneyCents(inv.amountCents)}</span>${badge(inv.status, /paid/i.test(inv.status) ? 'ok' : /sent/i.test(inv.status) ? 'info' : 'warn')}`
      : `<span class="money-inv note">Not created yet</span><button type="button" class="btn btn-sm" data-job-act="invoice:${kind}" data-job-id="${full.job.id}">Create ${label.toLowerCase()} invoice</button>`}</li>`;
  };
  return `<section class="job-sect" aria-labelledby="job-money-h"><h3 id="job-money-h">Money</h3>
<p class="note">${moneyCents(full.job.priceCents)} total, 50% upfront and 50% on delivery via Stripe Invoicing.</p>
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
  return `<section class="job-sect" aria-labelledby="job-tasks-h"><h3 id="job-tasks-h">Checklist</h3>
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
${d.content ? `<p class="vault-content">${esc(d.content)}</p>` : ''}</div>${items ? actMenu(`Actions for ${d.title}`, items) : ''}</li>`;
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
<p class="note">Links and text only for now. No file uploads in v1, so put files somewhere linkable and paste the link.</p>
<button type="submit" class="btn btn-sm btn-primary job-form-go">Add deliverable</button>
<p class="form-err job-form-err" role="alert"></p>
</form></section>`;
}

function handoffRow(h: Handoff): string {
  return `<li class="vault-row"><div class="vault-main">
<p class="vault-title">Handoff ${badge(h.status, HANDOFF_TONE[h.status])}<span class="vault-sub"> ${esc(fmtTime(h.createdAt))}${h.override ? ' · generated with override' : ''}</span></p>
${h.summary ? `<p class="vault-content">${esc(h.summary)}</p>` : ''}
${h.nextSteps ? `<p class="vault-sub">Next steps: ${esc(h.nextSteps)}</p>` : ''}
${h.missing.length ? `<p class="job-blocked">${badge('Missing at generation', 'warn')} ${h.missing.map(esc).join(', ')}</p>` : ''}
<div class="row-btns act-row">
<a class="btn btn-sm" href="/api/dashboard/handoff/${h.id}/download" download>Download</a>
${h.status === 'Draft' ? primaryBtn(`data-handoff-act="Approved" data-handoff-id="${h.id}"`, 'Approve') : ''}
${h.status === 'Approved' ? primaryBtn(`data-handoff-act="Sent" data-handoff-id="${h.id}"`, 'Mark sent') : ''}
</div></div></li>`;
}

function handoffs(full: JobFull): string {
  const missing = missingDeliverables(full.job.sprint, full.deliverables);
  return `<section class="job-sect" id="job-handoff" aria-labelledby="job-handoff-h"><h3 id="job-handoff-h">Handoff</h3>
${missing.length ? `<p class="job-blocked" data-handoff-missing>${badge('Missing deliverables', 'warn')} ${missing.map(esc).join(', ')}. Add them above, or override below on purpose.</p>` : '<p class="note">All deliverables are in. Generate the handoff when you are ready.</p>'}
<form class="job-form job-form-stack" data-job-form="handoff" data-job-id="${full.job.id}" novalidate>
<label class="field"><span>Summary</span><textarea name="summary" rows="3" maxlength="2000" placeholder="What was done, in plain words. Blank uses a plain default."></textarea></label>
<label class="field"><span>Next steps</span><textarea name="nextSteps" rows="2" maxlength="2000" placeholder="What happens next, and who owns it"></textarea></label>
<label class="switch job-override"><input type="checkbox" name="override" /> <span>Override missing deliverables. I know what is missing and want the handoff anyway.</span></label>
<button type="submit" class="btn btn-sm btn-primary job-form-go">Generate handoff</button>
<p class="form-err job-form-err" role="alert"></p>
</form>
${full.handoffs.length ? `<ul class="vault-list">${[...full.handoffs].sort((a, b) => b.createdAt - a.createdAt).map(handoffRow).join('')}</ul>` : '<p class="note">No handoff generated yet.</p>'}
</section>`;
}

function timeline(full: JobFull): string {
  const events = [...full.events].sort((a, b) => b.at - a.at);
  return `<section class="job-sect" aria-labelledby="job-timeline-h"><h3 id="job-timeline-h">Client timeline</h3>
${events.length ? `<ul class="timeline">${events.map((e) => `<li class="timeline-row"><span class="timeline-what">${esc(e.label)}</span><span class="timeline-meta">${esc(e.actor)} · ${esc(fmtTime(e.at))}</span></li>`).join('')}</ul>` : '<p class="note">Nothing on the timeline yet. Job, invoice, deliverable and handoff changes land here.</p>'}
</section>`;
}

export function jobWorkspaceHtml(full: JobFull): string {
  const { job } = full;
  const p = progressOf(full.tasks);
  return `<header class="drawer-head job-ws-head">
<div class="drawer-titles"><p class="drawer-kind">Job workspace</p><h2 id="job-ws-title" tabindex="-1">${esc(job.client)}</h2>
<p class="job-meta">${esc(sprintLabel(job.sprint))} · ${moneyCents(job.priceCents)} · ${esc(fmtDay(job.startDate))}${job.dueDate ? ` to ${esc(fmtDay(job.dueDate))}` : ''}</p></div>
<span class="drawer-head-acts"><button type="button" class="btn icon" data-close aria-label="Close workspace"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></span>
</header>
<div class="drawer-scroll job-ws-scroll">
<div class="job-ws-top">
<div class="job-progress grow">${progressBar(p, `Progress for ${job.client}`)}<span class="job-pct">${p.percent}% · ${p.done}/${p.total} tasks</span></div>
${badge(job.phase, 'info')}${badge(job.status, JOB_TONE[job.status])}
</div>
${phaseStatus(full)}
${agreementCardHtml(full)}
${expectations(full)}
${p.blocked ? `<p class="job-blocked">${badge(`${p.blocked} blocked`, 'alert')}${p.blockedTitle ? ` ${esc(p.blockedTitle)}` : ''}</p>` : ''}
${ga4Card(full)}
${moneyChain(full)}
${checklist(full)}
${vault(full)}
${handoffs(full)}
${timeline(full)}
</div>`;
}
