// Feature B: pure HTML renderer for "Insights & strategy" atop the Scorecards tab.
// No DOM, no inline style attributes (widths use data-w so CSP style-src 'self' holds),
// every chart uses role="img" + aria-label with an adjacent semantic data table.
import type { DashboardSnapshot } from '../dashboard-model.ts';
import {
  computeInsights,
  type AuditCheck,
  type BreakdownRow,
  type InsightsReport,
  type Recommendation,
  type SampleStatus,
} from '../insights.ts';
import { moneyCents } from './jobs-view.ts';
import type { ViewState } from './view.ts';

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CAT_LABEL: Record<Recommendation['category'], string> = {
  money: 'Money',
  time: 'Time',
  energy: 'Energy',
};
const CAT_TONE: Record<Recommendation['category'], string> = {
  money: 'tone-warn',
  time: 'tone-info',
  energy: 'tone-plain',
};
const CONF_TONE: Record<Recommendation['confidence'], string> = {
  high: 'tone-ok',
  medium: 'tone-info',
  low: 'tone-plain',
};
const AUDIT_TONE: Record<AuditCheck['status'], string> = {
  alert: 'tone-alert',
  warn: 'tone-warn',
  pass: 'tone-ok',
};
const AUDIT_LABEL: Record<AuditCheck['status'], string> = {
  alert: 'Action needed',
  warn: 'Check',
  pass: 'OK',
};

function badge(text: string, tone = 'tone-plain'): string {
  return `<span class="badge ${tone}"><span class="dot" aria-hidden="true"></span>${esc(text)}</span>`;
}

function fmtRate(rate: number | null, status: SampleStatus, den?: number): string {
  if (status === 'insufficient' || rate === null) return 'Insufficient data';
  const base = `${rate}%`;
  return status === 'small' ? `${base} (small sample${den !== undefined ? `, n=${den}` : ''})` : base;
}

function fmtDays(d: number | null): string {
  return d === null ? '—' : `${d}d`;
}

function barWidth(value: number, max: number): string {
  if (!max || value <= 0) return '0';
  return String(Math.max(4, Math.min(100, Math.round((value / max) * 100))));
}

function deepLink(href: string, label: string, cls = 'btn btn-sm'): string {
  return `<a class="${cls}" href="${esc(href)}">${esc(label)}</a>`;
}

function recommendationsCard(report: InsightsReport): string {
  if (!report.recommendations.length) {
    return `<section class="card card-pad ins-card" aria-labelledby="ins-rec-h">
      <div class="ins-card-head"><h3 id="ins-rec-h">Prioritized next actions</h3></div>
      <p class="note">No flagged bottlenecks or pending actions right now.</p>
    </section>`;
  }
  const items = report.recommendations.map((r) => `<li class="ins-rec">
    <div class="ins-rec-body">
      <div class="ins-rec-tags">${badge(CAT_LABEL[r.category], CAT_TONE[r.category])} ${badge(`${r.confidence} confidence`, CONF_TONE[r.confidence])}</div>
      <p class="ins-rec-title">${esc(r.title)}</p>
      <p class="note">${esc(r.evidence)}</p>
    </div>
    ${deepLink(r.href, r.actionLabel)}
  </li>`).join('');
  return `<section class="card card-pad ins-card" aria-labelledby="ins-rec-h">
    <div class="ins-card-head"><h3 id="ins-rec-h">Prioritized next actions</h3><span class="note">Ranked: Money → Time → Energy</span></div>
    <ul class="ins-rec-list">${items}</ul>
  </section>`;
}

function funnelCard(report: InsightsReport): string {
  const max = Math.max(1, ...report.funnel.map((s) => s.count));
  const summary = report.funnel.map((s) => `${s.label}: ${s.count}`).join(', ');
  const bars = report.funnel.map((s) => {
    const convText = s.prevCount === null
      ? 'Start'
      : s.status === 'insufficient'
        ? 'Insufficient data'
        : `${s.conversionPct}%${s.smallSample ? ' · small sample' : ''}`;
    return `<div class="ins-bar-row">
      <div class="ins-bar-meta"><span class="ins-bar-lbl">${esc(s.label)}</span><span class="ins-bar-val">${s.count} <span class="note">(${esc(convText)})</span></span></div>
      <div class="ins-bar-track"><span class="ins-bar-fill" data-w="${barWidth(s.count, max)}"></span></div>
    </div>`;
  }).join('');
  const tableRows = report.funnel.map((s) => `<tr>
    <td>${esc(s.label)}</td>
    <td class="num">${s.count}</td>
    <td class="num">${s.prevCount === null ? '—' : esc(fmtRate(s.conversionPct, s.status, s.prevCount))}</td>
    <td>${esc(s.note)}</td>
  </tr>`).join('');
  return `<section class="card card-pad ins-card" aria-labelledby="ins-funnel-h">
    <div class="ins-card-head"><h3 id="ins-funnel-h">Funnel conversion</h3><span class="note">Stage counts &amp; step-to-step rate</span></div>
    <div class="ins-bars" role="img" aria-label="Funnel conversion counts: ${esc(summary)}">${bars}</div>
    <details class="ins-table-fold"><summary>Funnel data table</summary>
      <div class="table-wrap"><table class="ins-table"><caption class="sr-only">Funnel conversion stages</caption>
        <thead><tr><th scope="col">Stage</th><th scope="col" class="num">Count</th><th scope="col" class="num">From prior</th><th scope="col">Note</th></tr></thead>
        <tbody>${tableRows}</tbody>
      </table></div>
    </details>
  </section>`;
}

function revenueProposalsCard(report: InsightsReport): string {
  const rev = report.revenue;
  const p = report.proposals;
  const goalHtml = rev.goal
    ? `<p class="note">Goal pace: ${esc(moneyCents(rev.goal.remainingCents))} left by ${esc(rev.goal.date)} (${rev.goal.progressPct}% collected${rev.goal.paceStatus === 'met' ? ' · goal met' : rev.goal.paceStatus === 'past-due' ? ' · target date passed' : rev.goal.neededPerMonthCents !== null ? ` · ~${esc(moneyCents(rev.goal.neededPerMonthCents))}/mo needed` : ''}).</p>`
    : '';
  const propWinText = fmtRate(p.winRate, p.winRateStatus, p.approvedOrSent);
  const cyclesRows = report.cycles.map((c) => `<tr>
    <td>${esc(c.label)}</td>
    <td class="num">${c.sampleSize}</td>
    <td class="num">${c.status === 'insufficient' ? 'Insufficient data' : `${esc(fmtDays(c.avgDays))}${c.smallSample ? ' (small n)' : ''}`}</td>
    <td class="num">${esc(fmtDays(c.medianDays))}</td>
  </tr>`).join('');
  return `<section class="card card-pad ins-card" aria-labelledby="ins-rev-h">
    <div class="ins-card-head"><h3 id="ins-rev-h">Revenue, proposals &amp; cycle times</h3></div>
    <ul class="ins-grid">
      <li class="ins-stat"><span class="stat-label">Collected</span><span class="stat-value">${esc(moneyCents(rev.collectedCents))}</span><span class="stat-note">${rev.collectedCount} paid</span></li>
      <li class="ins-stat"><span class="stat-label">Outstanding</span><span class="stat-value">${esc(moneyCents(rev.outstandingCents))}</span><span class="stat-note">${rev.outstandingCount} sent</span></li>
      <li class="ins-stat"><span class="stat-label">Overdue</span><span class="stat-value">${esc(moneyCents(rev.overdueCents))}</span><span class="stat-note">${rev.overdueCount} past due</span></li>
      <li class="ins-stat"><span class="stat-label">Proposal win rate</span><span class="stat-value ins-val-sm">${esc(propWinText)}</span><span class="stat-note">${p.wonCount}/${p.approvedOrSent} approved/sent won</span></li>
      <li class="ins-stat"><span class="stat-label">Avg proposal value</span><span class="stat-value">${p.avgValueCents === null ? '—' : esc(moneyCents(p.avgValueCents))}</span><span class="stat-note">${p.total} total proposals</span></li>
    </ul>
    ${goalHtml}
    <div class="table-wrap"><table class="ins-table"><caption class="sr-only">Average cycle days</caption>
      <thead><tr><th scope="col">Cycle</th><th scope="col" class="num">n</th><th scope="col" class="num">Avg</th><th scope="col" class="num">Median</th></tr></thead>
      <tbody>${cyclesRows}</tbody>
    </table></div>
  </section>`;
}

function agingFollowupsCard(report: InsightsReport): string {
  const sa = report.stageAging;
  const fu = report.followups;
  const stageRows = sa.byStage.length
    ? sa.byStage.map((r) => `<tr><td>${esc(r.stage)}</td><td class="num">${r.count}</td><td class="num">${esc(fmtDays(r.avgDays))}</td><td class="num">${esc(fmtDays(r.medianDays))}</td><td class="num">${esc(fmtDays(r.maxDays))}</td></tr>`).join('')
    : '';
  const oldestHtml = sa.oldest.length
    ? `<ul class="ins-mini-list">${sa.oldest.map((o) => `<li><a href="${esc(o.href)}">${esc(o.name)}</a> <span class="note">${esc(o.status)} · ${o.days}d since ${esc(o.found)}</span></li>`).join('')}</ul>`
    : '<p class="note">No active prospects with found dates yet.</p>';
  const fuHtml = fu.items.length
    ? `<ul class="ins-mini-list">${fu.items.slice(0, 6).map((f) => `<li><a href="${esc(f.href)}">${esc(f.title)}</a> <span class="note">${f.daysOverdue > 0 ? `${f.daysOverdue}d overdue` : 'Due today'} · ${esc(f.reason)}</span></li>`).join('')}</ul>`
    : '<p class="note">No overdue follow-ups right now.</p>';
  return `<section class="card card-pad ins-card" aria-labelledby="ins-age-h">
    <div class="ins-card-head"><h3 id="ins-age-h">Stage aging &amp; follow-ups</h3><span class="note">${fu.overdueCount} overdue · ${fu.dueTodayCount} due today</span></div>
    <p class="note">${esc(sa.basisNote.replace(/\.+$/, ''))}${sa.overallAvgDays !== null ? ` · avg ${sa.overallAvgDays}d, median ${sa.overallMedianDays}d` : ''}${sa.missingDateCount ? ` · ${sa.missingDateCount} missing found date` : ''}.</p>
    ${stageRows ? `<div class="table-wrap"><table class="ins-table"><caption class="sr-only">Active prospect aging by stage</caption>
      <thead><tr><th scope="col">Stage</th><th scope="col" class="num">Count</th><th scope="col" class="num">Avg</th><th scope="col" class="num">Med</th><th scope="col" class="num">Oldest</th></tr></thead>
      <tbody>${stageRows}</tbody>
    </table></div>` : ''}
    <div class="ins-sub"><h4>Oldest active prospects</h4>${oldestHtml}</div>
    <div class="ins-sub"><h4>Overdue &amp; due follow-ups</h4>${fuHtml}</div>
  </section>`;
}

function breakdownBlock(title: string, rows: readonly BreakdownRow[]): string {
  if (!rows.length) return `<div class="ins-sub"><h4>${esc(title)}</h4><p class="note">Insufficient data.</p></div>`;
  const max = Math.max(1, ...rows.map((r) => r.count));
  const summary = rows.slice(0, 6).map((r) => `${r.label}: ${r.count} (${r.wonCount} won)`).join(', ');
  const bars = rows.slice(0, 6).map((r) => `<div class="ins-bar-row">
    <div class="ins-bar-meta"><span class="ins-bar-lbl">${esc(r.label)}</span><span class="ins-bar-val">${r.count} <span class="note">(${r.wonCount} won · ${esc(r.smallSample ? 'small n' : r.wonRate === null ? '—' : `${r.wonRate}%`)})</span></span></div>
    <div class="ins-bar-track"><span class="ins-bar-fill" data-w="${barWidth(r.count, max)}"></span></div>
  </div>`).join('');
  const trs = rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${r.count}</td><td class="num">${r.wonCount}</td><td class="num">${esc(fmtRate(r.wonRate, r.status, r.count))}</td></tr>`).join('');
  return `<div class="ins-sub">
    <h4>${esc(title)}</h4>
    <div class="ins-bars" role="img" aria-label="${esc(title)} breakdown: ${esc(summary)}">${bars}</div>
    <details class="ins-table-fold"><summary>${esc(title)} table</summary>
      <div class="table-wrap"><table class="ins-table"><caption class="sr-only">${esc(title)} counts and win rate</caption>
        <thead><tr><th scope="col">${esc(title)}</th><th scope="col" class="num">Count</th><th scope="col" class="num">Won</th><th scope="col" class="num">Won rate</th></tr></thead>
        <tbody>${trs}</tbody>
      </table></div>
    </details>
  </div>`;
}

function breakdownsCard(report: InsightsReport): string {
  return `<section class="card card-pad ins-card" aria-labelledby="ins-brk-h">
    <div class="ins-card-head"><h3 id="ins-brk-h">Breakdowns</h3><span class="note">Small samples (n &lt; 3) labeled</span></div>
    ${breakdownBlock('Source', report.breakdowns.source)}
    ${breakdownBlock('Area', report.breakdowns.area)}
    ${breakdownBlock('Confidence', report.breakdowns.confidence)}
    ${breakdownBlock('Country', report.breakdowns.country)}
    ${breakdownBlock('Currency', report.breakdowns.currency)}
    <p class="note">Revenue by currency, never mixed: ${(report.revenue.byCurrency??[]).map(g=>`${esc(g.currency)} collected ${esc(moneyCents(g.collectedMinor,g.currency))} · outstanding ${esc(moneyCents(g.outstandingMinor,g.currency))}`).join(' | ')||'Insufficient data'}.</p>
  </section>`;
}

function messagingAndJobsCard(report: InsightsReport): string {
  const m = report.messaging;
  const j = report.jobs;
  const statusRows = j.byStatus.map((r) => `<tr><td>${esc(r.status)}</td><td class="num">${r.count}</td><td class="num">${esc(fmtDays(r.avgAgeDays))}</td></tr>`).join('');
  const phaseRows = j.byPhase.map((r) => `<tr><td>${esc(r.phase)}</td><td class="num">${r.count}</td><td class="num">${esc(fmtDays(r.avgAgeDays))}</td></tr>`).join('');
  const stalledList = [...j.blockedJobs.map((b) => `<li><a href="${esc(b.href)}">${esc(b.client)}</a> <span class="note">Blocked (${b.blockedTasks} tasks) · ${esc(b.phase)} · ${b.ageDays}d</span></li>`), ...j.qaJobs.map((q) => `<li><a href="${esc(q.href)}">${esc(q.client)}</a> <span class="note">QA · ${esc(q.phase)} · ${q.ageDays}d</span></li>`)].join('');
  return `<section class="card card-pad ins-card" aria-labelledby="ins-ops-h">
    <div class="ins-card-head"><h3 id="ins-ops-h">Messaging &amp; job bottlenecks</h3></div>
    <ul class="ins-grid">
      <li class="ins-stat"><span class="stat-label">Tracked sent</span><span class="stat-value">${m.trackedSentKeys}</span><span class="stat-note">${m.commsSent} comm · ${m.loggedSends} logged sends</span></li>
      <li class="ins-stat"><span class="stat-label">Response rate</span><span class="stat-value ins-val-sm">${esc(fmtRate(m.responseRate, m.status, m.trackedSentKeys))}</span><span class="stat-note">${m.repliedCount} replied</span></li>
      <li class="ins-stat"><span class="stat-label">Open jobs</span><span class="stat-value">${j.openCount}</span><span class="stat-note">${j.blockedJobs.length} blocked · ${j.qaJobs.length} QA · ${j.overdueJobs.length} overdue</span></li>
    </ul>
    <p class="note">${esc(m.note)}</p>
    ${statusRows ? `<div class="ins-sub"><h4>Jobs by status</h4><div class="table-wrap"><table class="ins-table"><caption class="sr-only">Jobs by status and average age</caption><thead><tr><th scope="col">Status</th><th scope="col" class="num">Count</th><th scope="col" class="num">Avg age</th></tr></thead><tbody>${statusRows}</tbody></table></div></div>` : '<p class="note">No jobs recorded yet.</p>'}
    ${phaseRows ? `<div class="ins-sub"><h4>Open jobs by phase</h4><div class="table-wrap"><table class="ins-table"><caption class="sr-only">Open jobs by phase</caption><thead><tr><th scope="col">Phase</th><th scope="col" class="num">Count</th><th scope="col" class="num">Avg age</th></tr></thead><tbody>${phaseRows}</tbody></table></div></div>` : ''}
    ${stalledList ? `<div class="ins-sub"><h4>Blocked &amp; QA aging</h4><ul class="ins-mini-list">${stalledList}</ul></div>` : ''}
  </section>`;
}

function auditsCard(report: InsightsReport): string {
  const flagged = report.audits.filter((a) => a.status !== 'pass');
  const passing = report.audits.filter((a) => a.status === 'pass');
  const row = (a: AuditCheck) => `<li class="ins-audit">
    <div class="ins-audit-body">
      <div class="ins-rec-tags">${badge(AUDIT_LABEL[a.status], AUDIT_TONE[a.status])} <span class="ins-audit-title">${esc(a.title)}</span></div>
      <p class="note">${esc(a.detail.replace(/\.+$/, ''))}${a.samples.length ? ` (examples: ${esc(a.samples.join(', '))})` : ''}.</p>
    </div>
    ${a.status !== 'pass' ? deepLink(a.href, a.actionLabel) : ''}
  </li>`;
  return `<section class="card card-pad ins-card" aria-labelledby="ins-audit-h">
    <div class="ins-card-head"><h3 id="ins-audit-h">Data &amp; workflow audit</h3><span class="note">${flagged.length} flagged · ${passing.length} OK</span></div>
    ${flagged.length ? `<ul class="ins-audit-list">${flagged.map(row).join('')}</ul>` : '<p class="note">All audit checks are currently clear.</p>'}
    ${passing.length ? `<details class="ins-table-fold"><summary>Passing checks (${passing.length})</summary><ul class="ins-audit-list">${passing.map(row).join('')}</ul></details>` : ''}
  </section>`;
}

export function insightsSectionHtml(s: DashboardSnapshot, st: ViewState): string {
  const report = computeInsights({
    snapshot: s,
    receivedAt: st.res?.receivedAt ?? null,
    goal: st.goal,
    proposals: st.res?.proposals ?? [],
    agreements: st.res?.agreements ?? [],
    jobs: st.res?.jobs ?? [],
    invoices: st.res?.invoices ?? [],
    approvalInvoices: st.res?.approvalInvoices ?? [],
    taps: st.taps ?? [],
    due: st.due ?? [],
    sends: st.res?.ops?.sends ?? [],
    includeTest: !!st.insightsIncludeTest,
    now: st.now ?? Date.now(),
  });
  const toggleNote = report.hiddenTestCount
    ? ` (${report.hiddenTestCount} ${report.includeTest ? 'included' : 'hidden'})`
    : '';
  const flagged = report.audits.filter((a) => a.status !== 'pass').length;
  const waiting = report.followups.overdueCount + report.followups.dueTodayCount;
  const fold = (label: string, hint: string, body: string) =>
    `<details class="score-fold"><summary class="fold-summary"><span class="fold-label"><span class="fold-title">${esc(label)}</span><span class="fold-hint">${esc(hint)}</span></span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary><div class="score-fold-body">${body}</div></details>`;
  return `<section class="section insights-root" aria-labelledby="insights-h">
    <div class="ins-head">
      <div class="ins-title-wrap">
        <h2 id="insights-h">Details, only if you want them</h2>
        <p class="note">Open one section at a time; nothing here needs action unless it says so.</p>
      </div>
      <label class="switch ins-toggle"><input id="insights-show-test" type="checkbox"${report.includeTest ? ' checked' : ''} /><span>Include test/mock data${esc(toggleNote)}</span></label>
    </div>
    ${fold('What to do next', report.recommendations.length ? `${report.recommendations.length} suggested` : 'Nothing flagged', recommendationsCard(report))}
    ${fold('How prospects move through', 'Found to won, step by step', funnelCard(report))}
    ${fold('Money and proposals', 'Collected, waiting, win rate', revenueProposalsCard(report))}
    ${fold('Who is waiting longest', waiting ? `${waiting} follow-ups due` : 'No follow-ups due', agingFollowupsCard(report))}
    ${fold('Where prospects come from', 'Source, area and confidence', breakdownsCard(report))}
    ${fold('Messages and jobs', 'Replies, blocked and QA work', messagingAndJobsCard(report))}
    ${fold('Checks on your records', flagged ? `${flagged} to look at` : 'All clear', auditsCard(report))}
    <details class="score-fold"><summary class="fold-summary"><span class="fold-label"><span class="fold-title">How these numbers are counted</span><span class="score-fold-hint">Plain rules, no invented benchmarks</span></span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary>
      <dl class="glossary score-glossary">
        <dt>Small samples</dt><dd>Any percentage with fewer than 3 records is labeled small sample. With no records it reads Insufficient data.</dd>
        <dt>Waiting time</dt><dd>Stage-change dates are not stored yet, so waiting time is measured from the day a prospect was found.</dd>
        <dt>Replies</dt><dd>Email and DM inboxes do not sync by themselves. A reply counts only when it is logged.</dd>
        <dt>Test rows</dt><dd>Sample and test records are left out unless you turn on the toggle above.</dd>
      </dl>
    </details>
  </section>`;
}
