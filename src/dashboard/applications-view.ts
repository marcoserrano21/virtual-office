// Pure HTML builder for the Applications queue view inside Dashboard -> Messages.
// DDD ubiquitous language: Application, Applicant, Review.
// Zero highlighted/accent borders, honest empty states, zero sample data in production.

import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  formatApplicationAnswers,
  type ApplicationRecord,
  type ApplicationStatus,
} from '../applications';

export interface ApplicationsState {
  loading: boolean;
  loaded: boolean;
  slow: boolean;
  error: string;
  intakeConfigured: boolean;
  items: ApplicationRecord[];
  statusFilter: ApplicationStatus | '';
  query: string;
  selectedId: string | null;
  saving: boolean;
  saveError: string;
  saveNote: string;
}

export function emptyApplicationsState(): ApplicationsState {
  return {
    loading: false,
    loaded: false,
    slow: false,
    error: '',
    intakeConfigured: false,
    items: [],
    statusFilter: '',
    query: '',
    selectedId: null,
    saving: false,
    saveError: '',
    saveNote: '',
  };
}

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function filterApplications(
  items: readonly ApplicationRecord[],
  statusFilter: ApplicationStatus | '',
  query: string,
): ApplicationRecord[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (!words.length) return true;
    const hay = [item.name, item.business, item.email, item.phone, item.notes, item.id].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function countNewApplications(items: readonly ApplicationRecord[]): number {
  return items.filter((i) => i.status === 'new').length;
}

function statusChipClass(status: ApplicationStatus): string {
  if (status === 'fit' || status === 'approved') return 'ok';
  if (status === 'no-fit') return 'alert';
  if (status === 'reviewing' || status === 'maybe') return 'warn';
  if (status === 'partner') return 'info';
  return 'plain';
}

export function applicationsQueueHtml(state: ApplicationsState, fmtTimeFn: (ms: number) => string): string {
  const head = `<div class="app-head">
    <div>
      <h2 class="app-title">Applications</h2>
      <p class="note">${state.intakeConfigured ? 'Incoming applications from /apply.' : 'Intake endpoint waiting for APPLICATIONS_INTAKE_SECRET.'}</p>
    </div>
    <button type="button" class="btn btn-sm" data-app-refresh>Refresh</button>
  </div>`;

  if (state.loading && !state.loaded) {
    return `<section class="card card-pad app-queue" aria-label="Applications queue" aria-busy="true" role="status">
      ${head}
      <div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div>
      <div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div>
      <p class="note sk-slow"${state.slow ? '' : ' hidden'}>Taking longer than usual…</p>
    </section>`;
  }

  if (state.error && !state.loaded) {
    return `<section class="card card-pad app-queue" aria-label="Applications queue">
      ${head}
      <div class="empty">
        <p class="empty-title">Couldn\u2019t load applications</p>
        <p>${esc(state.error)}</p>
        <div class="empty-cta"><button type="button" class="btn btn-sm btn-primary" data-app-refresh>Try again</button></div>
      </div>
    </section>`;
  }

  const counts = new Map<string, number>();
  for (const item of state.items) counts.set(item.status, (counts.get(item.status) ?? 0) + 1);

  const chip = (val: ApplicationStatus | '', label: string, n: number) => {
    const on = state.statusFilter === val;
    const x = on && val !== ''
      ? '<span class="chip-x" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></span>'
      : '';
    return `<button type="button" class="fchip" data-app-status="${esc(val)}" aria-pressed="${on}">${esc(label)}${n > 0 ? ` <span class="n">${n}</span>` : ''}${x}</button>`;
  };

  const filters = `<div class="app-toolbar">
    <div class="app-chips" role="group" aria-label="Filter applications by review status">
      ${chip('', 'All', state.items.length)}
      ${APPLICATION_STATUSES.map((st) => chip(st, APPLICATION_STATUS_LABELS[st], counts.get(st) ?? 0)).join('')}
    </div>
    <div class="msg-filters app-search-row">
      <label class="field">
        <span class="sr-only">Search applications</span>
        <input id="app-search" type="search" placeholder="Search applicant, business, or email" autocomplete="off" value="${esc(state.query)}" />
      </label>
    </div>
  </div>`;

  const hits = filterApplications(state.items, state.statusFilter, state.query);
  let body = '';
  if (!state.items.length) {
    body = `<div class="empty">
      <p class="empty-title">No applications yet</p>
      <p>${state.intakeConfigured ? 'New submissions from marco-serrano.com/apply appear here automatically.' : 'Set APPLICATIONS_INTAKE_SECRET and Netlify forwarding env vars to receive submissions here.'}</p>
    </div>`;
  } else if (!hits.length) {
    body = `<div class="empty">
      <p class="empty-title">No applications match</p>
      <p>Try a different search word or clear the status filter.</p>
      <div class="empty-cta"><button type="button" class="btn btn-sm" data-app-clear>Reset view</button></div>
    </div>`;
  } else {
    body = `<ul class="app-list" aria-label="Application list">
      ${hits.map((item) => {
        const ts = Number.isFinite(item.receivedAt) && item.receivedAt > 0 ? fmtTimeFn(item.receivedAt) : 'Time unknown';
        const isSample = item.id.startsWith('sample-') || /^sample\b/i.test(item.business);
        const dupBadge = item.duplicateOf
          ? `<span class="badge warn" title="Matches earlier application ${esc(item.duplicateOf)}">Duplicate</span>`
          : '';
        const sampleBadge = isSample ? `<span class="badge test">Sample</span>` : '';
        return `<li>
          <button type="button" class="app-row" data-app-open="${esc(item.id)}">
            <div class="app-row-main">
              <div class="app-row-top">
                <strong class="app-row-name">${esc(item.name)}</strong>
                ${item.business ? `<span class="app-row-biz">${esc(item.business)}</span>` : ''}
              </div>
              <p class="app-row-meta">${esc(item.email)} · ${esc(ts)}</p>
            </div>
            <div class="app-row-tags">
              ${sampleBadge}
              ${dupBadge}
              <span class="badge ${statusChipClass(item.status)}">${esc(APPLICATION_STATUS_LABELS[item.status])}</span>
            </div>
          </button>
        </li>`;
      }).join('')}
    </ul>`;
  }

  return `<section class="card card-pad app-queue" aria-label="Applications queue">
    ${head}
    ${filters}
    ${body}
  </section>`;
}

export function applicationDetailHtml(
  item: ApplicationRecord,
  state: Pick<ApplicationsState, 'saving' | 'saveError' | 'saveNote'>,
  fmtTimeFn: (ms: number) => string,
): string {
  const sections = formatApplicationAnswers(item.answersJson);
  const ts = Number.isFinite(item.receivedAt) && item.receivedAt > 0 ? fmtTimeFn(item.receivedAt) : 'Time unknown';
  const dupNote = item.duplicateOf
    ? `<div class="app-dup-banner" role="note"><strong>Possible duplicate:</strong> matches email or phone from earlier application <code>${esc(item.duplicateOf)}</code> within 90 days.</div>`
    : '';

  return `<div class="app-detail-content">
    ${dupNote}
    <div class="app-detail-meta">
      <div><span class="app-meta-label">Applicant</span><p>${esc(item.name)}</p></div>
      <div><span class="app-meta-label">Business</span><p>${esc(item.business || 'Not provided')}</p></div>
      <div><span class="app-meta-label">Email</span><p><a href="mailto:${esc(item.email)}">${esc(item.email)}</a></p></div>
      <div><span class="app-meta-label">Phone</span><p>${esc(item.phone)}</p></div>
      <div><span class="app-meta-label">Received</span><p>${esc(ts)}</p></div>
      <div><span class="app-meta-label">Reference</span><p><code>${esc(item.id)}</code></p></div>
    </div>

    <form id="app-review-form" class="app-review-box" novalidate data-app-id="${esc(item.id)}">
      <div class="app-review-grid">
        <label class="field">
          <span>Review status</span>
          <select name="status" id="app-review-status">
            ${APPLICATION_STATUSES.map((st) => `<option value="${esc(st)}"${item.status === st ? ' selected' : ''}>${esc(APPLICATION_STATUS_LABELS[st])}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>Internal review notes</span>
          <textarea name="notes" id="app-review-notes" rows="3" maxlength="2000" placeholder="Fit notes, missing info, recommended next step">${esc(item.notes)}</textarea>
        </label>
      </div>
      ${state.saveError ? `<p class="form-err" role="alert">${esc(state.saveError)}</p>` : ''}
      ${state.saveNote ? `<p class="note" role="status" aria-live="polite">${esc(state.saveNote)}</p>` : ''}
      <div class="goal-actions">
        <button type="submit" class="btn btn-primary"${state.saving ? ' disabled' : ''}>${state.saving ? 'Saving…' : 'Save review'}</button>
        <button type="button" class="btn" data-close>Close</button>
      </div>
    </form>

    <div class="app-answers">
      ${sections.map((sec) => `<section class="app-answer-group">
        <h3>${esc(sec.group)}</h3>
        <dl class="app-answer-dl">
          ${sec.items.map((row) => `<div class="app-answer-row"><dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd></div>`).join('')}
        </dl>
      </section>`).join('')}
    </div>
  </div>`;
}
