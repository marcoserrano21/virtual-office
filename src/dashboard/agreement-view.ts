// 3.1: Agreements. Pure HTML builders like jobs-view.ts (node can test them); every
// value goes through esc(). main.ts wires the clicks and the Record accepted dialog:
//   [data-agreement-create] POST /api/dashboard/agreement { proposalId }
//   [data-agreement-status] POST /api/dashboard/agreement/:id/status { status }
//   [data-agreement-accept] opens the dialog, which posts status 'accepted' with the
//   date and method Marco records. The client accepts outside the app; nothing here
//   creates or forges a signature.
//
// Types and the price come from the backend contract (src/agreement.ts, re-exported
// by src/job.ts). Rendering stays defensive: an older response with no agreements
// list reads as none, and a job with no agreement field says so instead of guessing.
import { JOB_SPRINT_NAMES, MARKETING_PRICE_CENTS, requiredDeliverables, type JobFull, type JobSprint } from '../job';
import type { Agreement, AgreementStatus } from '../agreement';
import type { DashboardResponse } from '../dashboard-model';
import type { ProposalDraft } from '../proposal';
import { badge, esc, fmtDay, fmtTime, type Tone } from './view';

export type { Agreement, AgreementStatus };
export { MARKETING_PRICE_CENTS };

export const MARKETING_OPTION_LABEL = 'Marketing Strategy — $2,000 add-on sprint, 14-21 days, 50/50';
export const MARKETING_ADDON_NOTE =
  'Marketing Strategy add-on available: $2,000, 14-21 days, 50% upfront and 50% on delivery. ' +
  'It is an add-on sprint, not one of the three v5.1 proposal sprints, so it is not a proposal option here. ' +
  'Agree it with the client, then create it from New job.';
export const marketingDeliverables = (): string[] => requiredDeliverables('marketing');

export const agreementsOf = (res: DashboardResponse | null | undefined): Agreement[] =>
  res?.agreements ?? [];
/** The live agreement for a proposal: newest non-void one, else the newest void. */
export function agreementForProposal(res: DashboardResponse | null | undefined, proposalId: number | null): Agreement | null {
  if (proposalId === null) return null;
  const mine = agreementsOf(res).filter((a) => a.proposalId === proposalId)
    .sort((a, z) => z.updatedAt - a.updatedAt);
  return mine.find((a) => a.status !== 'void') ?? mine[0] ?? null;
}
/** JobFull.agreement from the backend; undefined while an older response has no field. */
export const agreementOfJob = (full: JobFull): Agreement | null | undefined =>
  full.agreement;

const money = (c: number) => `$${(c / 100).toLocaleString('en-US', { maximumFractionDigits: c % 100 ? 2 : 0 })}`;
const sprintName = (s: string) => JOB_SPRINT_NAMES[s as JobSprint] ?? s;

export const AGREEMENT_LABEL: Record<AgreementStatus, string> = {
  draft: 'Agreement draft', sent: 'Agreement sent', accepted: 'Agreement accepted', void: 'Agreement void',
};
const AGREEMENT_TONE: Record<AgreementStatus, Tone> = { draft: 'warn', sent: 'info', accepted: 'ok', void: 'plain' };
export const agreementBadge = (a: Agreement) => badge(AGREEMENT_LABEL[a.status] ?? `Agreement ${a.status}`, AGREEMENT_TONE[a.status] ?? 'plain');

const dots = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
/** The one 3-dot menu, same <details> pattern as proposal drafts and job cards. */
const actMenu = (label: string, items: string) =>
  `<details class="act-menu"><summary class="btn icon kmenu" aria-label="${esc(label)}" title="${esc(label)}">${dots}</summary><div class="act-menu-pop">${items}</div></details>`;

/** Expandable terms summary. Only terms the record actually carries are listed. */
export function agreementTermsHtml(a: Agreement): string {
  const rows: [string, string][] = [
    ['Scope', a.terms?.scope], ['Timeline', a.terms?.timeline], ['Revision', a.terms?.revision],
    ['Payment', a.terms?.payment], ['IP', a.terms?.ip], ['Support', a.terms?.support],
  ].filter((r): r is [string, string] => typeof r[1] === 'string' && r[1].trim().length > 0);
  const body = rows.length
    ? `<dl class="facts agreement-facts">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
    : '<p class="note">No terms summary on this record.</p>';
  return `<details class="agreement-terms"><summary>Terms summary</summary>${body}</details>`;
}

function agreementNote(a: Agreement): string {
  switch (a.status) {
    case 'draft': return 'Draft agreement. Nothing is sent until you log it as sent.';
    case 'sent': return `Sent${a.sentAt ? ` ${fmtTime(a.sentAt)}` : ''}. Waiting on the client to accept outside the app.`;
    case 'accepted': return `Accepted${a.acceptedDate ? ` ${fmtDay(a.acceptedDate)}` : ''}${a.acceptedMethod ? ` via ${a.acceptedMethod}` : ''}, recorded by Marco. The client accepted outside the app.`;
    case 'void': return 'This agreement is void. Create a new one if the work is still going ahead.';
  }
}

/** Primary action for a pending agreement, plus the 3-dot menu for the rest. */
function agreementActs(a: Agreement): string {
  const primary = a.status === 'draft'
    ? `<button type="button" class="btn btn-sm btn-primary" data-agreement-status="${a.id}:sent">Log as sent (doesn't send)</button>`
    : a.status === 'sent'
      ? `<button type="button" class="btn btn-sm btn-primary" data-agreement-accept="${a.id}" aria-haspopup="dialog">Record accepted</button>`
      : a.status === 'void'
        ? `<button type="button" class="btn btn-sm btn-primary" data-agreement-create="${a.proposalId}">Create new agreement</button>`
        : '';
  const menu = a.status === 'draft' || a.status === 'sent'
    ? actMenu(`Actions for the ${a.client} agreement`,
      `<button type="button" class="menu-act del-btn" data-agreement-status="${a.id}:void">Void agreement</button>`)
    : '';
  return primary || menu ? `<div class="row-btns act-row agreement-acts">${primary}${menu}</div>` : '';
}

/**
 * The Agreement section inside a proposal draft in the prospect drawer.
 * Only an approved or sent proposal gets one; a draft proposal shows nothing.
 */
export function agreementSectionHtml(d: ProposalDraft, a: Agreement | null): string {
  if (d.id === null || (d.status !== 'approved' && d.status !== 'sent')) return '';
  if (!a) {
    return `<section class="agreement" aria-label="Agreement for ${esc(d.projectName)}">
<div class="agreement-head"><strong class="sect-label">Agreement</strong>${badge('No agreement yet', 'warn')}</div>
<p class="note">Create the short written agreement from this proposal, send it to the client, then record their acceptance here before creating the job.</p>
<div class="row-btns act-row agreement-acts"><button type="button" class="btn btn-sm btn-primary" data-agreement-create="${d.id}">Create agreement</button></div>
</section>`;
  }
  return `<section class="agreement" aria-label="Agreement for ${esc(d.projectName)}">
<div class="agreement-head"><strong class="sect-label">Agreement</strong>${agreementBadge(a)}</div>
<p class="note">${esc(agreementNote(a))}</p>
${agreementActs(a)}
${agreementTermsHtml(a)}
</section>`;
}

/** The agreement status card in the job workspace: reference, state, next action. */
export function agreementCardHtml(full: JobFull): string {
  const a = agreementOfJob(full);
  const head = (extra: string) => `<h3 id="job-agreement-h">Agreement ${extra}</h3>`;
  if (a === undefined) {
    return `<section class="job-sect" aria-labelledby="job-agreement-h">${head('')}
<p class="note">Agreement status is not in this data yet. Refresh once the office has it.</p></section>`;
  }
  if (!a) {
    const create = full.job.proposalId !== null
      ? `<div class="row-btns act-row agreement-acts"><button type="button" class="btn btn-sm btn-primary" data-agreement-create="${full.job.proposalId}">Create agreement</button></div>`
      : '';
    return `<section class="job-sect" aria-labelledby="job-agreement-h">${head(badge('No agreement on record', 'warn'))}
<p class="note">No agreement is on record for this job. ${full.job.proposalId !== null ? 'Create one from the proposal, send it, and record the client acceptance.' : 'This job was started by hand, so there is no proposal to create one from.'}</p>
${create}</section>`;
  }
  return `<section class="job-sect" aria-labelledby="job-agreement-h">${head(agreementBadge(a))}
<p class="note">${esc(agreementNote(a))}</p>
<dl class="facts agreement-facts">
<dt>Client</dt><dd>${esc(a.client)}</dd>
<dt>Sprint</dt><dd>${esc(sprintName(a.sprint))} · ${money(a.priceCents)}</dd>
<dt>Reference</dt><dd>Agreement #${esc(String(a.id))} · Proposal #${esc(String(a.proposalId))}</dd>
${a.sentAt ? `<dt>Sent</dt><dd>${esc(fmtTime(a.sentAt))}</dd>` : ''}
${a.acceptedDate ? `<dt>Accepted</dt><dd>${esc(fmtDay(a.acceptedDate))}${a.acceptedMethod ? ` via ${esc(a.acceptedMethod)}` : ''}</dd>` : ''}
</dl>
${agreementActs(a)}
${agreementTermsHtml(a)}
</section>`;
}

/** Agreements still waiting on Marco, for the Today approval inbox. */
export const pendingAgreements = (res: DashboardResponse | null | undefined): Agreement[] =>
  agreementsOf(res)
    .filter((a) => a.status === 'draft' || a.status === 'sent')
    .sort((a, z) => z.updatedAt - a.updatedAt);
export const agreementInboxSub = (a: Agreement): string =>
  `${sprintName(a.sprint)} · ${money(a.priceCents)} · ${a.status === 'draft' ? 'Draft, not sent yet' : 'Sent, waiting on acceptance'}`;
