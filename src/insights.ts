// Pure Insights & Strategy engine (Feature B).
// Zero DOM, injected `now: number`, explicit `.ts` imports so plain Node tests it directly.
// Rules are deterministic; no invented benchmarks; never emits fake percentages when
// denominator is 0; flags small samples (n < 3) everywhere.
import type { Communication, DashboardSnapshot, Goal, Project, Prospect } from './dashboard-model.ts';
import { daysBetween, etDay, type FollowupDue, type Tap } from './dashboard-taps.ts';
import { outstandingCents, paidTotalCents, type InvoiceFact, type MessageSend } from './ops.ts';
import type { ApprovalInvoice, JobFull } from './job.ts';
import type { ProposalDraft } from './proposal.ts';
import type { Agreement } from './agreement.ts';
import { normalizeName } from './manual-prospect.ts';
import { findPlaceholders } from './placeholder-lint.ts';

function isMockText(...vals: (string | null | undefined)[]): boolean {
  for (const v of vals) {
    if (!v) continue;
    if (/\bMOCK\b/i.test(v)) return true;
    if (/^\s*\[?TEST\]?(?:[\s:_-]|$)/i.test(v)) return true;
    if (/\bTEST\s*#?\d+\b/i.test(v)) return true;
  }
  return false;
}
const isMockOrTest = (opts: { test?: boolean; text?: (string | null | undefined)[] }): boolean =>
  opts.test === true || isMockText(...(opts.text ?? []));

function voidedJobHalves(jobs: readonly JobFull[]): { jobId: number; client: string; invoiceKind: 'deposit' | 'final' }[] {
  const out: { jobId: number; client: string; invoiceKind: 'deposit' | 'final' }[] = [];
  for (const full of jobs) {
    for (const kind of ['deposit', 'final'] as const) {
      const hasLive = full.invoices.some((i) => i.kind === kind && !i.deletedAt && i.status !== 'void');
      const hasVoid = full.invoices.some((i) => i.kind === kind && (!!i.deletedAt || i.status === 'void'));
      if (hasVoid && !hasLive) out.push({ jobId: full.job.id, client: full.job.client, invoiceKind: kind });
    }
  }
  return out;
}

export const SMALL_SAMPLE_N = 3;
export const STALE_SYNC_MS = 48 * 3_600_000;
export const OVERDUE_APPROVAL_MS = 48 * 3_600_000;

export type SampleStatus = 'ok' | 'small' | 'insufficient';

export interface RateResult {
  rate: number | null;
  smallSample: boolean;
  status: SampleStatus;
}

export interface InsightsInput {
  snapshot: DashboardSnapshot | null;
  receivedAt: number | null;
  goal?: Goal;
  proposals?: readonly ProposalDraft[];
  agreements?: readonly Agreement[];
  jobs?: readonly JobFull[];
  invoices?: readonly InvoiceFact[];
  approvalInvoices?: readonly ApprovalInvoice[];
  taps?: readonly Tap[];
  due?: readonly FollowupDue[];
  sends?: readonly MessageSend[];
  includeTest?: boolean;
  now: number;
}

export interface FunnelStep {
  key: 'prospects' | 'contacted' | 'replied' | 'proposal' | 'won' | 'job' | 'paid';
  label: string;
  count: number;
  prevCount: number | null;
  conversionPct: number | null;
  smallSample: boolean;
  status: SampleStatus;
  note: string;
}

export interface StageAgeRow {
  stage: string;
  count: number;
  datedCount: number;
  avgDays: number | null;
  medianDays: number | null;
  maxDays: number | null;
}

export interface OldestProspect {
  id: string;
  key: string;
  name: string;
  status: string;
  days: number;
  found: string;
  href: string;
}

export interface FollowupItem {
  key: string;
  title: string;
  reason: string;
  dueDay: string;
  daysOverdue: number;
  href: string;
}

export interface CycleMetric {
  key: 'found_to_proposal' | 'proposal_to_agreement' | 'job_start_to_delivered';
  label: string;
  sampleSize: number;
  avgDays: number | null;
  medianDays: number | null;
  smallSample: boolean;
  status: SampleStatus;
  note: string;
}

export interface BreakdownRow {
  label: string;
  count: number;
  wonCount: number;
  wonRate: number | null;
  smallSample: boolean;
  status: SampleStatus;
}

export interface JobStatusRow {
  status: string;
  count: number;
  avgAgeDays: number | null;
  medianAgeDays: number | null;
}

export interface JobPhaseRow {
  phase: string;
  count: number;
  avgAgeDays: number | null;
}

export interface AuditCheck {
  id:
    | 'stale-sync'
    | 'duplicate-prospects'
    | 'placeholder-text'
    | 'missing-contact-website'
    | 'no-next-step'
    | 'overdue-approvals'
    | 'void-invoice-trap'
    | 'missing-invoice-delivered';
  severity: 'high' | 'medium' | 'low';
  status: 'alert' | 'warn' | 'pass';
  title: string;
  count: number;
  detail: string;
  samples: string[];
  href: string;
  actionLabel: string;
}

export interface Recommendation {
  id: string;
  category: 'money' | 'time' | 'energy';
  priority: number;
  title: string;
  evidence: string;
  sampleSize: number;
  confidence: 'high' | 'medium' | 'low';
  href: string;
  actionLabel: string;
}

export interface InsightsReport {
  generatedAt: number;
  today: string;
  includeTest: boolean;
  hiddenTestCount: number;
  funnel: FunnelStep[];
  stageAging: {
    byStage: StageAgeRow[];
    overallAvgDays: number | null;
    overallMedianDays: number | null;
    missingDateCount: number;
    oldest: OldestProspect[];
    basisNote: string;
  };
  followups: {
    overdueCount: number;
    dueTodayCount: number;
    items: FollowupItem[];
  };
  proposals: {
    total: number;
    draft: number;
    changesRequested: number;
    approved: number;
    sent: number;
    approvedOrSent: number;
    wonCount: number;
    winRate: number | null;
    winRateSmallSample: boolean;
    winRateStatus: SampleStatus;
    avgValueCents: number | null;
    openPipelineCents: number;
  };
  revenue: {
    collectedCents: number;
    collectedCount: number;
    outstandingCents: number;
    outstandingCount: number;
    overdueCents: number;
    overdueCount: number;
    draftCents: number;
    draftCount: number;
    byCurrency: {currency:string;collectedMinor:number;outstandingMinor:number;count:number}[];
    goal: {
      amountCents: number;
      date: string;
      remainingCents: number;
      progressPct: number;
      daysRemaining: number;
      neededPerMonthCents: number | null;
      paceStatus: 'met' | 'past-due' | 'tracked';
    } | null;
  };
  cycles: CycleMetric[];
  breakdowns: {
    source: BreakdownRow[];
    area: BreakdownRow[];
    confidence: BreakdownRow[];
    country: BreakdownRow[];
    currency: BreakdownRow[];
  };
  messaging: {
    drafts: number;
    awaitingApproval: number;
    approvedNotSent: number;
    commsSent: number;
    loggedSends: number;
    trackedSentKeys: number;
    repliedCount: number;
    responseRate: number | null;
    smallSample: boolean;
    status: SampleStatus;
    note: string;
  };
  jobs: {
    total: number;
    openCount: number;
    byStatus: JobStatusRow[];
    byPhase: JobPhaseRow[];
    blockedJobs: { id: number; client: string; phase: string; ageDays: number; blockedTasks: number; href: string }[];
    qaJobs: { id: number; client: string; phase: string; ageDays: number; href: string }[];
    overdueJobs: { id: number; client: string; phase: string; dueDate: string; daysOverdue: number; href: string }[];
  };
  audits: AuditCheck[];
  recommendations: Recommendation[];
}

// ---------- math helpers ----------

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function avg(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  let sum = 0;
  for (const x of xs) sum += x;
  return round1(sum / xs.length);
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round1(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

export function ratePct(num: number, den: number): RateResult {
  if (!Number.isFinite(den) || den <= 0) {
    return { rate: null, smallSample: false, status: 'insufficient' };
  }
  const rate = round1((num / den) * 100);
  if (den < SMALL_SAMPLE_N) {
    return { rate, smallSample: true, status: 'small' };
  }
  return { rate, smallSample: false, status: 'ok' };
}

function fmtUsd(cents: number): string {
  const abs = Math.round(cents);
  return `$${Math.floor(abs / 100).toLocaleString('en-US')}${abs % 100 ? `.${String(abs % 100).padStart(2, '0')}` : ''}`;
}

function confidenceOf(n: number): 'high' | 'medium' | 'low' {
  if (n >= 10) return 'high';
  if (n >= SMALL_SAMPLE_N) return 'medium';
  return 'low';
}

function isValidDateStr(d: string | null | undefined): d is string {
  return typeof d === 'string' && DATE_RE.test(d);
}

const isActiveProspect = (p: Prospect) => p.status !== 'Not a fit' && p.status !== 'Dropped';

const CONTACTED_STATUSES = new Set(['Outreach drafted', 'Contacted', 'Replied', 'Proposal', 'Won']);
const REPLIED_STATUSES = new Set(['Replied', 'Proposal', 'Won']);
const PROPOSAL_OR_WON = new Set(['Proposal', 'Won']);

// ---------- main engine ----------

export function computeInsights(input: InsightsInput): InsightsReport {
  const now = input.now;
  const today = etDay(now);
  const includeTest = input.includeTest === true;

  const rawProspects = input.snapshot?.prospects ?? [];
  const rawComms = input.snapshot?.communications ?? [];
  const rawProjects = input.snapshot?.projects ?? [];
  const rawProposals = input.proposals ?? [];
  const rawAgreements = input.agreements ?? [];
  const rawJobs = input.jobs ?? [];
  const rawInvoices = input.invoices ?? [];
  const rawApprovalInvoices = input.approvalInvoices ?? [];
  const rawTaps = input.taps ?? [];
  const rawDue = input.due ?? [];
  const rawSends = input.sends ?? [];

  const badProspectKeys = new Set<string>();
  const badCommKeys = new Set<string>();
  const badJobKeys = new Set<string>();
  const badProjectKeys = new Set<string>();

  for (const p of rawProspects) {
    if (isMockOrTest({ test: p.test, text: [p.name, p.source] })) badProspectKeys.add(`prospect:${p.id}`);
  }
  for (const c of rawComms) {
    if (isMockOrTest({ test: c.test, text: [c.title, c.who, c.source] })) badCommKeys.add(`comm:${c.id}`);
  }
  for (const pr of rawProjects) {
    if (isMockOrTest({ test: pr.test, text: [pr.title, pr.client, pr.source] })) badProjectKeys.add(`project:${pr.id}`);
  }
  for (const j of rawJobs) {
    if (j.job.test === true || isMockOrTest({ text: [j.job.client] }) || (j.job.prospectKey && badProspectKeys.has(j.job.prospectKey))) {
      badJobKeys.add(`job:${j.job.id}`);
    }
  }

  let hiddenTestCount = 0;
  const keep = <T>(xs: readonly T[], isBad: (x: T) => boolean): T[] => {
    const out: T[] = [];
    for (const x of xs) {
      if (isBad(x)) {
        hiddenTestCount++;
        if (includeTest) out.push(x);
      } else {
        out.push(x);
      }
    }
    return out;
  };

  const prospects = keep(rawProspects, (p) => badProspectKeys.has(`prospect:${p.id}`));
  const comms: Communication[] = keep(rawComms, (c) => badCommKeys.has(`comm:${c.id}`));
  const projects: Project[] = keep(rawProjects, (pr) => badProjectKeys.has(`project:${pr.id}`));
  const proposals = keep(rawProposals, (p) => isMockOrTest({ text: [p.clientName, p.projectName] }) || badProspectKeys.has(p.prospectKey));
  const agreements = keep(rawAgreements, (a) => isMockOrTest({ text: [a.client] }) || badProspectKeys.has(a.prospectKey));
  const jobs = keep(rawJobs, (j) => badJobKeys.has(`job:${j.job.id}`));
  const invoices = keep(rawInvoices, (i) => i.test === true || isMockOrTest({ text: [i.client, i.number] }));
  const approvalInvoices = keep(rawApprovalInvoices, (i) => i.test === true || isMockOrTest({ text: [i.client, i.number] }));
  const due = keep(rawDue, (d) => d.test || badProspectKeys.has(d.key) || badCommKeys.has(d.key) || badJobKeys.has(d.key) || badProjectKeys.has(d.key));
  const sends = keep(rawSends, (s) => badProspectKeys.has(s.key) || badCommKeys.has(s.key) || badJobKeys.has(s.key));
  const liveTaps = rawTaps.filter((t) => {
    if (t.undoneAt) return false;
    if (includeTest) return true;
    return !badProspectKeys.has(t.key) && !badCommKeys.has(t.key) && !badProjectKeys.has(t.key) && !isMockOrTest({ text: [t.title] });
  });

  // Lookup maps
  const prospectByKey = new Map<string, Prospect>();
  for (const p of prospects) prospectByKey.set(`prospect:${p.id}`, p);

  const proposalById = new Map<number, ProposalDraft>();
  const proposalProspectKeys = new Set<string>();
  for (const p of proposals) {
    if (p.id !== null) proposalById.set(p.id, p);
    proposalProspectKeys.add(p.prospectKey);
  }

  const acceptedAgreementProspectKeys = new Set<string>();
  const acceptedAgreementProposalIds = new Set<number>();
  for (const a of agreements) {
    if (a.status === 'accepted') {
      acceptedAgreementProspectKeys.add(a.prospectKey);
      acceptedAgreementProposalIds.add(a.proposalId);
    }
  }

  const jobProspectKeys = new Set<string>();
  const jobProposalIds = new Set<number>();
  for (const j of jobs) {
    if (j.job.prospectKey) jobProspectKeys.add(j.job.prospectKey);
    if (j.job.proposalId !== null) jobProposalIds.add(j.job.proposalId);
  }

  const outreachSends = sends.filter((s) => s.sendKind !== 'reply');
  const replySends = sends.filter((s) => s.sendKind === 'reply');
  const sendKeys = new Set<string>(outreachSends.map((s) => s.key));
  const liveSentTapKeys = new Set<string>();
  const liveRepliedTapKeys = new Set<string>(replySends.map((s) => s.key));
  for (const t of liveTaps) {
    if (t.kind === 'sent') liveSentTapKeys.add(t.key);
    if (t.kind === 'replied') liveRepliedTapKeys.add(t.key);
  }

  const isProspectWon = (p: Prospect): boolean => {
    const key = `prospect:${p.id}`;
    return p.status === 'Won' || acceptedAgreementProspectKeys.has(key) || jobProspectKeys.has(key);
  };

  // ---------- 1. Funnel ----------
  const fProspects = prospects.length;
  const fContacted = prospects.filter((p) => {
    const key = `prospect:${p.id}`;
    return CONTACTED_STATUSES.has(p.status)
      || p.logged === 'sent' || p.logged === 'followup' || p.logged === 'replied'
      || sendKeys.has(key) || liveSentTapKeys.has(key) || liveRepliedTapKeys.has(key)
      || proposalProspectKeys.has(key) || acceptedAgreementProspectKeys.has(key) || jobProspectKeys.has(key);
  }).length;
  const fReplied = prospects.filter((p) => {
    const key = `prospect:${p.id}`;
    return REPLIED_STATUSES.has(p.status)
      || p.logged === 'replied' || liveRepliedTapKeys.has(key)
      || proposalProspectKeys.has(key) || acceptedAgreementProspectKeys.has(key) || jobProspectKeys.has(key);
  }).length;
  const propProspectSet = new Set<string>(proposalProspectKeys);
  for (const p of prospects) {
    if (PROPOSAL_OR_WON.has(p.status)) propProspectSet.add(`prospect:${p.id}`);
  }
  const fProposal = propProspectSet.size;
  const wonSet = new Set<string>(acceptedAgreementProspectKeys);
  for (const p of prospects) {
    if (p.status === 'Won') wonSet.add(`prospect:${p.id}`);
  }
  const fWon = wonSet.size;
  const fJob = jobs.length;
  const usdInvoices = invoices.filter((i) => (i.currency ?? 'USD') === 'USD');
  const paidInvoices = usdInvoices.filter((i) => i.status === 'paid');
  const fPaid = invoices.filter((i) => i.status === 'paid').length;

  const makeStep = (
    key: FunnelStep['key'], label: string, count: number, prevCount: number | null, note: string,
  ): FunnelStep => {
    if (prevCount === null) {
      return { key, label, count, prevCount: null, conversionPct: null, smallSample: count < SMALL_SAMPLE_N, status: count > 0 ? (count < SMALL_SAMPLE_N ? 'small' : 'ok') : 'insufficient', note };
    }
    const r = ratePct(count, prevCount);
    return { key, label, count, prevCount, conversionPct: r.rate, smallSample: r.smallSample, status: r.status, note };
  };

  const funnel: FunnelStep[] = [
    makeStep('prospects', 'Prospects', fProspects, null, 'All active and archived prospects in view'),
    makeStep('contacted', 'Contacted / reaching out', fContacted, fProspects, 'Status drafted/contacted+, logged sent, or downstream record'),
    makeStep('replied', 'Replied', fReplied, fContacted, 'Status replied+, logged replied, or downstream record'),
    makeStep('proposal', 'Proposal', fProposal, fReplied, 'Unique prospects with a proposal or Proposal/Won status'),
    makeStep('won', 'Won / accepted agreement', fWon, fProposal, 'Won status or accepted agreement'),
    makeStep('job', 'Job created', fJob, fWon, 'Sold sprint jobs (manual jobs included)'),
    makeStep('paid', 'Paid invoices', fPaid, fJob, 'Counts paid invoices; a 50/50 job can have 2 invoices'),
  ];

  // ---------- 2. Stage aging ----------
  const activeProspects = prospects.filter(isActiveProspect);
  const allAges: number[] = [];
  const ageByStage = new Map<string, { count: number; ages: number[] }>();
  const datedOldest: OldestProspect[] = [];
  let missingDateCount = 0;

  for (const p of activeProspects) {
    let bucket = ageByStage.get(p.status);
    if (!bucket) { bucket = { count: 0, ages: [] }; ageByStage.set(p.status, bucket); }
    bucket.count++;
    if (isValidDateStr(p.found)) {
      const days = Math.max(0, daysBetween(p.found, today));
      bucket.ages.push(days);
      allAges.push(days);
      datedOldest.push({ id: p.id, key: `prospect:${p.id}`, name: p.name, status: p.status, days, found: p.found, href: `#prospect:${p.id}` });
    } else {
      missingDateCount++;
    }
  }
  const byStage: StageAgeRow[] = [...ageByStage.entries()]
    .map(([stage, b]) => ({
      stage,
      count: b.count,
      datedCount: b.ages.length,
      avgDays: avg(b.ages),
      medianDays: median(b.ages),
      maxDays: b.ages.length ? Math.max(...b.ages) : null,
    }))
    .sort((a, b) => (b.avgDays ?? -1) - (a.avgDays ?? -1) || b.count - a.count || a.stage.localeCompare(b.stage));

  datedOldest.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));

  // ---------- 3. Follow-ups ----------
  const fuByKey = new Map<string, FollowupItem>();
  const putFu = (item: FollowupItem) => {
    const prev = fuByKey.get(item.key);
    if (!prev || item.daysOverdue > prev.daysOverdue) fuByKey.set(item.key, item);
  };
  for (const d of due) {
    if (d.daysOverdue >= 0) {
      putFu({
        key: d.key,
        title: d.title,
        reason: d.reason,
        dueDay: d.dueDay,
        daysOverdue: d.daysOverdue,
        href: d.key.includes(':') ? `#${d.key}` : '#today',
      });
    }
  }
  for (const p of activeProspects) {
    if (isValidDateStr(p.nextStepDue) && p.nextStepDue <= today) {
      const key = `prospect:${p.id}`;
      putFu({
        key,
        title: p.name,
        reason: p.nextStep ? `Next step: ${p.nextStep}` : 'Next step due',
        dueDay: p.nextStepDue,
        daysOverdue: Math.max(0, daysBetween(p.nextStepDue, today)),
        href: `#${key}`,
      });
    }
  }
  const prospectByNormName = new Map<string, Prospect>();
  for (const p of prospects) prospectByNormName.set(normalizeName(p.name), p);
  for (const s of outreachSends) {
    if (liveRepliedTapKeys.has(s.key)) continue;
    let p = prospectByKey.get(s.key);
    if (!p && s.key.startsWith('comm:')) {
      const comm = comms.find((c) => `comm:${c.id}` === s.key);
      if (comm?.who) p = prospectByNormName.get(normalizeName(comm.who));
    }
    if (p && (p.logged === 'replied' || REPLIED_STATUSES.has(p.status))) continue;
    // Prospect's explicit nextStepDue overrides the derived +3 business day replyDue.
    const effectiveDue = (p && isValidDateStr(p.nextStepDue)) ? p.nextStepDue : s.replyDue;
    if (!isValidDateStr(effectiveDue) || effectiveDue > today) continue;
    const label = p?.name
      ?? comms.find((c) => `comm:${c.id}` === s.key)?.title
      ?? jobs.find((j) => `job:${j.job.id}` === s.key)?.job.client
      ?? s.key;
    putFu({
      key: s.key,
      title: label,
      reason: `Reply due after ${s.channel} send (${s.sentDate})`,
      dueDay: effectiveDue,
      daysOverdue: Math.max(0, daysBetween(effectiveDue, today)),
      href: s.key.includes(':') ? `#${s.key}` : '#messages',
    });
  }
  const allFollowups = [...fuByKey.values()].sort((a, b) => b.daysOverdue - a.daysOverdue || a.title.localeCompare(b.title));
  const overdueCount = allFollowups.filter((x) => x.daysOverdue > 0).length;
  const dueTodayCount = allFollowups.filter((x) => x.daysOverdue === 0).length;

  // ---------- 4. Proposals ----------
  const pDraft = proposals.filter((p) => p.status === 'draft').length;
  const pChanges = proposals.filter((p) => p.status === 'changes-requested').length;
  const pApproved = proposals.filter((p) => p.status === 'approved').length;
  const pSent = proposals.filter((p) => p.status === 'sent').length;
  const approvedOrSentProposals = proposals.filter((p) => p.status === 'approved' || p.status === 'sent');
  const wonProposals = approvedOrSentProposals.filter((p) =>
    p.id !== null && (acceptedAgreementProposalIds.has(p.id) || jobProposalIds.has(p.id)),
  );
  const propWin = ratePct(wonProposals.length, approvedOrSentProposals.length);
  const avgValueCents = proposals.length
    ? Math.round(proposals.reduce((sum, p) => sum + p.priceCents, 0) / proposals.length)
    : null;
  const openPipelineCents = proposals
    .filter((p) => p.id === null || (!acceptedAgreementProposalIds.has(p.id) && !jobProposalIds.has(p.id)))
    .reduce((sum, p) => sum + p.priceCents, 0);

  // ---------- 5. Revenue & Goal Pace ----------
  const collectedCents = paidTotalCents(usdInvoices);
  const collectedCount = paidInvoices.length;
  const sentInvoices = usdInvoices.filter((i) => i.status === 'sent');
  const outstandingInvCents = outstandingCents(usdInvoices);
  const outstandingCount = sentInvoices.length;
  const overdueInvoices = sentInvoices.filter((i) => isValidDateStr(i.dueDate) && i.dueDate < today);
  const overdueCents = overdueInvoices.reduce((s, i) => s + i.amountCents, 0);
  const draftInvoicesList = usdInvoices.filter((i) => i.status === 'draft');
  const draftCents = draftInvoicesList.reduce((s, i) => s + i.amountCents, 0);

  let goalReport: InsightsReport['revenue']['goal'] = null;
  if (input.goal) {
    const amountCents = Math.round(input.goal.amount * 100);
    const remainingCents = Math.max(0, amountCents - collectedCents);
    const progressPct = amountCents > 0 ? Math.min(100, round1((collectedCents / amountCents) * 100)) : 0;
    const daysRemaining = isValidDateStr(input.goal.date) ? daysBetween(today, input.goal.date) : 0;
    let paceStatus: 'met' | 'past-due' | 'tracked' = 'tracked';
    let neededPerMonthCents: number | null = null;
    if (remainingCents <= 0) {
      paceStatus = 'met';
      neededPerMonthCents = 0;
    } else if (daysRemaining <= 0) {
      paceStatus = 'past-due';
    } else {
      neededPerMonthCents = Math.round((remainingCents / Math.max(1, daysRemaining)) * 30.44);
    }
    goalReport = { amountCents, date: input.goal.date, remainingCents, progressPct, daysRemaining, neededPerMonthCents, paceStatus };
  }

  // ---------- 6. Cycle times ----------
  const foundToProposalDays: number[] = [];
  for (const prop of proposals) {
    const p = prospectByKey.get(prop.prospectKey);
    if (p && isValidDateStr(p.found) && isValidDateStr(prop.date)) {
      const d = daysBetween(p.found, prop.date);
      if (d >= 0) foundToProposalDays.push(d);
    }
  }
  const proposalToAgreementDays: number[] = [];
  for (const a of agreements) {
    if (a.status !== 'accepted' || !isValidDateStr(a.acceptedDate)) continue;
    const prop = proposalById.get(a.proposalId);
    if (prop && isValidDateStr(prop.date)) {
      const d = daysBetween(prop.date, a.acceptedDate);
      if (d >= 0) proposalToAgreementDays.push(d);
    }
  }
  const jobStartToDeliveredDays: number[] = [];
  for (const j of jobs) {
    if (j.job.status !== 'Delivered' && j.job.status !== 'Closed') continue;
    if (!isValidDateStr(j.job.startDate)) continue;
    const deliveredEvents = j.events
      .filter((e) => e.kind === 'job.status' && /to Delivered$/i.test(e.label))
      .sort((a, b) => a.at - b.at);
    const deliveredAt = deliveredEvents[0]?.at ?? (j.job.status === 'Delivered' ? j.job.updatedAt : null);
    if (deliveredAt) {
      const d = daysBetween(j.job.startDate, etDay(deliveredAt));
      if (d >= 0) jobStartToDeliveredDays.push(d);
    }
  }

  const makeCycle = (
    key: CycleMetric['key'], label: string, xs: number[], note: string,
  ): CycleMetric => ({
    key,
    label,
    sampleSize: xs.length,
    avgDays: avg(xs),
    medianDays: median(xs),
    smallSample: xs.length > 0 && xs.length < SMALL_SAMPLE_N,
    status: xs.length === 0 ? 'insufficient' : xs.length < SMALL_SAMPLE_N ? 'small' : 'ok',
    note,
  });

  const cycles: CycleMetric[] = [
    makeCycle('found_to_proposal', 'Found → proposal', foundToProposalDays, 'Requires both prospect found date and proposal date'),
    makeCycle('proposal_to_agreement', 'Proposal → agreement accepted', proposalToAgreementDays, 'Requires proposal date and recorded acceptance date'),
    makeCycle('job_start_to_delivered', 'Job start → delivered', jobStartToDeliveredDays, 'Uses Delivered status event timestamp (or updatedAt while Delivered)'),
  ];

  // ---------- 7. Breakdowns ----------
  const buildBreakdown = (getLabel: (p: Prospect) => string): BreakdownRow[] => {
    const map = new Map<string, { count: number; won: number }>();
    for (const p of prospects) {
      const label = getLabel(p);
      let b = map.get(label);
      if (!b) { b = { count: 0, won: 0 }; map.set(label, b); }
      b.count++;
      if (isProspectWon(p)) b.won++;
    }
    return [...map.entries()]
      .map(([label, b]) => {
        const r = ratePct(b.won, b.count);
        return { label, count: b.count, wonCount: b.won, wonRate: r.rate, smallSample: r.smallSample, status: r.status };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };

  const breakdowns = {
    source: buildBreakdown((p) => {
      if (p.source === 'Added in dashboard') return 'Manual (Marco)';
      if (p.source?.trim()) return p.source.trim();
      return 'Unknown';
    }),
    area: buildBreakdown((p) => p.area?.trim() || 'Not recorded'),
    confidence: buildBreakdown((p) => p.confidence ?? 'Not recorded'),
    country: buildBreakdown((p) => p.country ?? 'Not recorded'),
    currency: buildBreakdown((p) => p.currency ?? 'USD'),
  };

  // ---------- 8. Messaging ----------
  const msgDrafts = comms.filter((c) => c.status === 'Draft prepared').length;
  const msgAwaiting = comms.filter((c) => c.status === "Awaiting Marco's approval").length;
  const msgApproved = comms.filter((c) => c.status === 'Approved').length;
  const msgCommsSent = comms.filter((c) => c.status === 'Sent' || c.status === 'Follow-up required').length;

  const trackedSentKeys = new Set<string>();
  for (const c of comms) {
    if (c.status === 'Sent' || c.status === 'Follow-up required' || c.logged === 'sent' || c.logged === 'followup' || c.logged === 'replied') {
      trackedSentKeys.add(`comm:${c.id}`);
    }
  }
  for (const s of outreachSends) trackedSentKeys.add(s.key);
  for (const k of liveSentTapKeys) trackedSentKeys.add(k);

  const repliedKeys = new Set<string>();
  for (const c of comms) if (c.logged === 'replied') repliedKeys.add(`comm:${c.id}`);
  for (const p of prospects) if (p.logged === 'replied' || REPLIED_STATUSES.has(p.status)) repliedKeys.add(`prospect:${p.id}`);
  for (const s of replySends) repliedKeys.add(s.key);
  for (const k of liveRepliedTapKeys) repliedKeys.add(k);

  // Only count replies against keys we know were sent (keeps rate <= 100%).
  const repliedFromSent = [...repliedKeys].filter((k) => trackedSentKeys.has(k)).length;
  const msgRate = ratePct(repliedFromSent, trackedSentKeys.size);
  const messaging = {
    drafts: msgDrafts,
    awaitingApproval: msgAwaiting,
    approvedNotSent: msgApproved,
    commsSent: msgCommsSent,
    loggedSends: outreachSends.length,
    trackedSentKeys: trackedSentKeys.size,
    repliedCount: repliedKeys.size,
    responseRate: msgRate.rate,
    smallSample: msgRate.smallSample,
    status: msgRate.status,
    note: trackedSentKeys.size === 0
      ? 'Insufficient data: no sent outreach logged yet.'
      : 'Replies are only counted when logged as Replied (no inbox auto-sync).',
  };

  // ---------- 9. Jobs bottlenecks ----------
  const openJobs = jobs.filter((j) => j.job.status !== 'Delivered' && j.job.status !== 'Closed');
  const statusBuckets = new Map<string, number[]>();
  const phaseBuckets = new Map<string, number[]>();
  const blockedJobs: InsightsReport['jobs']['blockedJobs'] = [];
  const qaJobs: InsightsReport['jobs']['qaJobs'] = [];
  const overdueJobs: InsightsReport['jobs']['overdueJobs'] = [];

  for (const j of jobs) {
    const startAge = isValidDateStr(j.job.startDate) ? Math.max(0, daysBetween(j.job.startDate, today)) : Math.max(0, Math.floor((now - j.job.createdAt) / DAY_MS));
    const arr = statusBuckets.get(j.job.status) ?? [];
    arr.push(startAge);
    statusBuckets.set(j.job.status, arr);

    if (j.job.status !== 'Delivered' && j.job.status !== 'Closed') {
      const updatedAge = Math.max(0, Math.floor((now - j.job.updatedAt) / DAY_MS));
      const pArr = phaseBuckets.get(j.job.phase) ?? [];
      pArr.push(updatedAge);
      phaseBuckets.set(j.job.phase, pArr);

      const blockedTasks = j.tasks.filter((t) => t.status === 'blocked').length;
      if (j.job.status === 'Blocked' || blockedTasks > 0) {
        blockedJobs.push({ id: j.job.id, client: j.job.client, phase: j.job.phase, ageDays: updatedAge, blockedTasks, href: `#job:${j.job.id}` });
      }
      if (j.job.status === 'QA') {
        qaJobs.push({ id: j.job.id, client: j.job.client, phase: j.job.phase, ageDays: updatedAge, href: `#job:${j.job.id}` });
      }
      if (isValidDateStr(j.job.dueDate) && j.job.dueDate < today) {
        overdueJobs.push({ id: j.job.id, client: j.job.client, phase: j.job.phase, dueDate: j.job.dueDate, daysOverdue: daysBetween(j.job.dueDate, today), href: `#job:${j.job.id}` });
      }
    }
  }
  blockedJobs.sort((a, b) => b.ageDays - a.ageDays || b.blockedTasks - a.blockedTasks);
  qaJobs.sort((a, b) => b.ageDays - a.ageDays);
  overdueJobs.sort((a, b) => b.daysOverdue - a.daysOverdue);

  const byStatus: JobStatusRow[] = [...statusBuckets.entries()]
    .map(([status, ages]) => ({ status, count: ages.length, avgAgeDays: avg(ages), medianAgeDays: median(ages) }))
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
  const byPhase: JobPhaseRow[] = [...phaseBuckets.entries()]
    .map(([phase, ages]) => ({ phase, count: ages.length, avgAgeDays: avg(ages) }))
    .sort((a, b) => (b.avgAgeDays ?? 0) - (a.avgAgeDays ?? 0) || b.count - a.count);

  // ---------- 10. Audit checks (8 deterministic checks) ----------
  const audits: AuditCheck[] = [];

  // 1. Stale sync
  const syncAgeMs = input.receivedAt ? Math.max(0, now - input.receivedAt) : null;
  const syncStale = !input.snapshot || syncAgeMs === null || syncAgeMs > STALE_SYNC_MS;
  audits.push({
    id: 'stale-sync',
    severity: 'medium',
    status: syncStale ? 'warn' : 'pass',
    title: 'Sync freshness',
    count: syncStale ? 1 : 0,
    detail: !input.snapshot || syncAgeMs === null
      ? 'No dashboard snapshot synced yet.'
      : syncStale
        ? `Last sync was ${Math.floor(syncAgeMs / 3_600_000)} hours ago (over 48h threshold).`
        : `Synced ${Math.max(0, Math.floor(syncAgeMs / 3_600_000))} hours ago.`,
    samples: [],
    href: '#today',
    actionLabel: 'Open Today',
  });

  // 2. Duplicate prospects (normalized name)
  const normGroups = new Map<string, Prospect[]>();
  for (const p of prospects) {
    const k = normalizeName(p.name);
    if (!k) continue;
    const g = normGroups.get(k) ?? [];
    g.push(p);
    normGroups.set(k, g);
  }
  const dupGroups = [...normGroups.values()].filter((g) => g.length > 1);
  audits.push({
    id: 'duplicate-prospects',
    severity: 'low',
    status: dupGroups.length ? 'warn' : 'pass',
    title: 'Duplicate prospect names',
    count: dupGroups.length,
    detail: dupGroups.length
      ? `${dupGroups.length} normalized name ${dupGroups.length === 1 ? 'group has' : 'groups have'} duplicates.`
      : 'No duplicate normalized prospect names found.',
    samples: dupGroups.slice(0, 4).map((g) => `${g[0].name} (×${g.length})`),
    href: '#work',
    actionLabel: 'Review Work',
  });

  // 3. Placeholder text in drafts/messages/proposals/deliverables/handoffs
  const phItems: { label: string; href: string }[] = [];
  for (const c of comms) {
    if (c.status === 'Draft prepared' || c.status === "Awaiting Marco's approval") {
      if (findPlaceholders(c.title).length) phItems.push({ label: `Message: ${c.title}`, href: `#comm:${c.id}` });
    }
  }
  for (const p of proposals) {
    if (p.status === 'draft' || p.status === 'changes-requested') {
      const text = [p.projectName, p.coreProblem, p.problemDetail, p.successOutcome, p.primaryOutcome, p.operationalOutcome, p.measurementOutcome].join('\n');
      if (findPlaceholders(text).length) phItems.push({ label: `Proposal: ${p.projectName}`, href: `#${p.prospectKey}` });
    }
  }
  for (const j of jobs) {
    for (const d of j.deliverables) {
      if (d.status === 'Draft' && findPlaceholders([d.title, d.content ?? ''].join('\n')).length) {
        phItems.push({ label: `Deliverable: ${d.title}`, href: `#job:${j.job.id}` });
      }
    }
    for (const h of j.handoffs) {
      if (h.status === 'Draft' && findPlaceholders([h.summary, h.nextSteps].join('\n')).length) {
        phItems.push({ label: `Handoff: ${j.job.client}`, href: `#job:${j.job.id}` });
      }
    }
  }
  audits.push({
    id: 'placeholder-text',
    severity: 'medium',
    status: phItems.length ? 'alert' : 'pass',
    title: 'Placeholder text in drafts',
    count: phItems.length,
    detail: phItems.length
      ? `${phItems.length} draft ${phItems.length === 1 ? 'item contains' : 'items contain'} template leftovers (e.g. [NAME], TBD, lorem).`
      : 'No template placeholders detected in draft titles or text.',
    samples: phItems.slice(0, 4).map((x) => x.label),
    href: phItems[0]?.href ?? '#messages',
    actionLabel: 'Fix draft',
  });

  // 4. Missing contact / website on active prospects
  const missingBoth = activeProspects.filter((p) => !p.contact?.trim() && !p.website?.trim());
  const missingEither = activeProspects.filter((p) => !p.contact?.trim() || !p.website?.trim());
  audits.push({
    id: 'missing-contact-website',
    severity: 'low',
    status: missingEither.length ? 'warn' : 'pass',
    title: 'Missing contact or website',
    count: missingEither.length,
    detail: missingEither.length
      ? `${missingEither.length} active ${missingEither.length === 1 ? 'prospect is' : 'prospects are'} missing contact or website (${missingBoth.length} missing both).`
      : 'Every active prospect has both contact and website recorded.',
    samples: missingEither.slice(0, 4).map((p) => p.name),
    href: missingEither[0] ? `#prospect:${missingEither[0].id}` : '#work',
    actionLabel: 'Open prospect',
  });

  // 5. No next step / follow-up on active prospects
  const noNextStep = activeProspects.filter((p) => !p.nextStep?.trim() && !p.nextStepDue && !fuByKey.has(`prospect:${p.id}`));
  audits.push({
    id: 'no-next-step',
    severity: 'low',
    status: noNextStep.length ? 'warn' : 'pass',
    title: 'Active prospects with no next step',
    count: noNextStep.length,
    detail: noNextStep.length
      ? `${noNextStep.length} active ${noNextStep.length === 1 ? 'prospect has' : 'prospects have'} no next step, due date, or active follow-up.`
      : 'Every active prospect has a next step or scheduled follow-up.',
    samples: noNextStep.slice(0, 4).map((p) => p.name),
    href: noNextStep[0] ? `#prospect:${noNextStep[0].id}` : '#work',
    actionLabel: 'Set next step',
  });

  // 6. Overdue approvals (>48h)
  const overdueAppItems: string[] = [];
  for (const p of proposals) {
    if ((p.status === 'draft' || p.status === 'changes-requested') && p.createdAt && now - p.createdAt > OVERDUE_APPROVAL_MS) {
      overdueAppItems.push(`Proposal: ${p.projectName}`);
    }
  }
  for (const c of comms) {
    if (c.status === "Awaiting Marco's approval" && isValidDateStr(c.updated) && daysBetween(c.updated, today) > 2) {
      overdueAppItems.push(`Message: ${c.title}`);
    }
  }
  for (const j of jobs) {
    for (const d of j.deliverables) {
      if (d.status === 'Draft' && now - d.createdAt > OVERDUE_APPROVAL_MS) overdueAppItems.push(`Deliverable: ${d.title}`);
    }
    for (const h of j.handoffs) {
      if (h.status === 'Draft' && now - h.createdAt > OVERDUE_APPROVAL_MS) overdueAppItems.push(`Handoff: ${j.job.client}`);
    }
  }
  for (const inv of approvalInvoices) {
    if (now - inv.createdAt > OVERDUE_APPROVAL_MS) overdueAppItems.push(`Invoice: ${inv.number}`);
  }
  audits.push({
    id: 'overdue-approvals',
    severity: 'medium',
    status: overdueAppItems.length ? 'warn' : 'pass',
    title: 'Approvals waiting over 48 hours',
    count: overdueAppItems.length,
    detail: overdueAppItems.length
      ? `${overdueAppItems.length} approval ${overdueAppItems.length === 1 ? 'item has' : 'items have'} waited more than 48 hours.`
      : 'No approval items waiting past 48 hours.',
    samples: overdueAppItems.slice(0, 4),
    href: '#today',
    actionLabel: 'Open Inbox',
  });

  // 7. Void invoice ready trap
  const voidTraps = voidedJobHalves(jobs);
  audits.push({
    id: 'void-invoice-trap',
    severity: 'high',
    status: voidTraps.length ? 'warn' : 'pass',
    title: 'Voided job invoices needing re-issue',
    count: voidTraps.length,
    detail: voidTraps.length
      ? `${voidTraps.length} job invoice ${voidTraps.length === 1 ? 'half was' : 'halves were'} voided with no replacement (hidden from Ready until re-issued).`
      : 'No voided job invoices awaiting re-issue.',
    samples: voidTraps.slice(0, 4).map((v) => `${v.client ?? 'Job'} (${v.invoiceKind ?? 'half'})`),
    href: voidTraps[0]?.jobId ? `#job:${voidTraps[0].jobId}` : '/invoicing',
    actionLabel: 'Review Invoicing',
  });

  // 8. Missing invoice for delivered job / project
  const missingInvItems: { label: string; href: string }[] = [];
  for (const j of jobs) {
    if (j.job.status === 'Delivered') {
      const hasLiveFinal = j.invoices.some((i) => i.kind === 'final' && !i.deletedAt && i.status !== 'void');
      const hasAnyLive = j.invoices.some((i) => !i.deletedAt && i.status !== 'void');
      if (!hasLiveFinal || !hasAnyLive) {
        missingInvItems.push({ label: `Job: ${j.job.client}`, href: `#job:${j.job.id}` });
      }
    }
  }
  const invoicedClients = new Set(invoices.filter((i) => !i.deletedAt && i.status !== 'void').map((i) => normalizeName(i.client)));
  for (const pr of projects) {
    if (pr.stage === 'Delivered' && (!pr.client || !invoicedClients.has(normalizeName(pr.client)))) {
      missingInvItems.push({ label: `Project: ${pr.title}`, href: '/invoicing' });
    }
  }
  audits.push({
    id: 'missing-invoice-delivered',
    severity: 'high',
    status: missingInvItems.length ? 'alert' : 'pass',
    title: 'Delivered work missing an invoice',
    count: missingInvItems.length,
    detail: missingInvItems.length
      ? `${missingInvItems.length} delivered ${missingInvItems.length === 1 ? 'item has' : 'items have'} no live final invoice on record.`
      : 'Every delivered job and project has a live invoice.',
    samples: missingInvItems.slice(0, 4).map((x) => x.label),
    href: missingInvItems[0]?.href ?? '/invoicing',
    actionLabel: 'Create invoice',
  });

  // ---------- 11. Prioritized recommendations (money > time > energy) ----------
  const recommendations: Recommendation[] = [];

  if (overdueInvoices.length > 0) {
    recommendations.push({
      id: 'collect-overdue-invoices',
      category: 'money',
      priority: 1000 + Math.min(99, overdueInvoices.length),
      title: `Collect ${fmtUsd(overdueCents)} in overdue invoices`,
      evidence: `${overdueInvoices.length} sent ${overdueInvoices.length === 1 ? 'invoice is' : 'invoices are'} past due date.`,
      sampleSize: overdueInvoices.length,
      confidence: confidenceOf(overdueInvoices.length),
      href: '/invoicing',
      actionLabel: 'Open Invoicing',
    });
  }
  if (missingInvItems.length > 0) {
    recommendations.push({
      id: 'bill-delivered-work',
      category: 'money',
      priority: 900 + Math.min(99, missingInvItems.length),
      title: `Invoice ${missingInvItems.length} delivered ${missingInvItems.length === 1 ? 'item' : 'items'}`,
      evidence: `Completed work without a live final invoice: ${missingInvItems.slice(0, 2).map((x) => x.label).join(', ')}.`,
      sampleSize: missingInvItems.length,
      confidence: confidenceOf(missingInvItems.length),
      href: missingInvItems[0].href,
      actionLabel: 'Open billing',
    });
  }
  if (voidTraps.length > 0) {
    recommendations.push({
      id: 'reissue-void-invoices',
      category: 'money',
      priority: 800 + Math.min(99, voidTraps.length),
      title: `Check ${voidTraps.length} voided job invoice ${voidTraps.length === 1 ? 'half' : 'halves'}`,
      evidence: 'Voided halves stay suppressed from Ready to invoice until explicitly re-issued.',
      sampleSize: voidTraps.length,
      confidence: confidenceOf(voidTraps.length),
      href: voidTraps[0]?.jobId ? `#job:${voidTraps[0].jobId}` : '/invoicing',
      actionLabel: 'Review voided',
    });
  }
  const openProps = proposals.filter((p) => p.status === 'draft' || p.status === 'changes-requested' || (p.status === 'approved' && p.id !== null && !acceptedAgreementProposalIds.has(p.id)));
  if (openProps.length > 0) {
    const val = openProps.reduce((s, p) => s + p.priceCents, 0);
    recommendations.push({
      id: 'advance-open-proposals',
      category: 'money',
      priority: 750 + Math.min(49, openProps.length),
      title: `Move ${openProps.length} open ${openProps.length === 1 ? 'proposal' : 'proposals'} forward`,
      evidence: `${fmtUsd(val)} in unclosed proposal value (draft, changes-requested, or awaiting agreement).`,
      sampleSize: openProps.length,
      confidence: confidenceOf(openProps.length),
      href: '#today',
      actionLabel: 'Open Today',
    });
  }
  if (outstandingCount > 0 && overdueInvoices.length === 0) {
    recommendations.push({
      id: 'track-outstanding-invoices',
      category: 'money',
      priority: 700,
      title: `Track ${fmtUsd(outstandingInvCents)} in sent invoices`,
      evidence: `${outstandingCount} open ${outstandingCount === 1 ? 'invoice is' : 'invoices are'} sent and within due date.`,
      sampleSize: outstandingCount,
      confidence: confidenceOf(outstandingCount),
      href: '/invoicing',
      actionLabel: 'Open Invoicing',
    });
  }

  if (blockedJobs.length > 0 || qaJobs.length > 0) {
    const n = blockedJobs.length + qaJobs.length;
    const first = blockedJobs[0] ?? qaJobs[0];
    recommendations.push({
      id: 'unblock-jobs',
      category: 'time',
      priority: 600 + Math.min(49, n),
      title: `Unblock ${blockedJobs.length} blocked / ${qaJobs.length} QA ${n === 1 ? 'job' : 'jobs'}`,
      evidence: `Oldest stalled item: ${first.client} (${first.ageDays}d since update).`,
      sampleSize: n,
      confidence: confidenceOf(n),
      href: first.href,
      actionLabel: 'Open job',
    });
  }
  if (overdueAppItems.length > 0) {
    recommendations.push({
      id: 'clear-overdue-approvals',
      category: 'time',
      priority: 550 + Math.min(49, overdueAppItems.length),
      title: `Clear ${overdueAppItems.length} overdue ${overdueAppItems.length === 1 ? 'approval' : 'approvals'}`,
      evidence: `Waiting over 48 hours: ${overdueAppItems.slice(0, 2).join(', ')}.`,
      sampleSize: overdueAppItems.length,
      confidence: confidenceOf(overdueAppItems.length),
      href: '#today',
      actionLabel: 'Review inbox',
    });
  }
  if (overdueCount > 0) {
    recommendations.push({
      id: 'clear-overdue-followups',
      category: 'time',
      priority: 500 + Math.min(49, overdueCount),
      title: `Follow up on ${overdueCount} overdue ${overdueCount === 1 ? 'thread' : 'threads'}`,
      evidence: `Oldest follow-up is ${allFollowups[0].daysOverdue}d past due (${allFollowups[0].title}).`,
      sampleSize: overdueCount,
      confidence: confidenceOf(overdueCount),
      href: allFollowups[0].href,
      actionLabel: 'Open oldest',
    });
  }
  if (syncStale) {
    recommendations.push({
      id: 'refresh-stale-sync',
      category: 'time',
      priority: 450,
      title: 'Sync fresh workspace data',
      evidence: input.receivedAt ? `Last sync was ${Math.floor((now - input.receivedAt) / 3_600_000)}h ago.` : 'No snapshot synced yet.',
      sampleSize: 1,
      confidence: 'high',
      href: '#today',
      actionLabel: 'Open Today',
    });
  }

  if (phItems.length > 0) {
    recommendations.push({
      id: 'remove-placeholders',
      category: 'energy',
      priority: 350 + Math.min(49, phItems.length),
      title: `Clean placeholders in ${phItems.length} ${phItems.length === 1 ? 'draft' : 'drafts'}`,
      evidence: `Approval is blocked on template leftovers like ${phItems[0].label}.`,
      sampleSize: phItems.length,
      confidence: 'high',
      href: phItems[0].href,
      actionLabel: 'Fix draft',
    });
  }
  if (dupGroups.length > 0) {
    recommendations.push({
      id: 'dedupe-prospects',
      category: 'energy',
      priority: 320 + Math.min(29, dupGroups.length),
      title: `Merge or remove ${dupGroups.length} duplicate prospect ${dupGroups.length === 1 ? 'name' : 'names'}`,
      evidence: `Matches after normalizing: ${dupGroups.slice(0, 2).map((g) => g[0].name).join(', ')}.`,
      sampleSize: dupGroups.length,
      confidence: confidenceOf(dupGroups.length),
      href: '#work',
      actionLabel: 'Review Work',
    });
  }
  if (noNextStep.length > 0 || missingBoth.length > 0) {
    const n = Math.max(noNextStep.length, missingBoth.length);
    recommendations.push({
      id: 'tighten-prospect-hygiene',
      category: 'energy',
      priority: 280,
      title: 'Fill missing next steps and contacts',
      evidence: `${noNextStep.length} active prospects lack a next step; ${missingBoth.length} lack both contact and website.`,
      sampleSize: n,
      confidence: confidenceOf(n),
      href: noNextStep[0] ? `#prospect:${noNextStep[0].id}` : '#work',
      actionLabel: 'Open Work',
    });
  }
  const bestSource = breakdowns.source.find((r) => r.count >= SMALL_SAMPLE_N && r.wonCount > 0 && r.wonRate !== null);
  if (bestSource) {
    recommendations.push({
      id: 'double-down-source',
      category: 'energy',
      priority: 200,
      title: `Source signal: ${bestSource.label}`,
      evidence: `${bestSource.wonCount}/${bestSource.count} won (${bestSource.wonRate}%) from this source.`,
      sampleSize: bestSource.count,
      confidence: confidenceOf(bestSource.count),
      href: '#work',
      actionLabel: 'View Work',
    });
  }

  if (!recommendations.length && prospects.length === 0 && jobs.length === 0 && invoices.length === 0) {
    recommendations.push({
      id: 'add-first-records',
      category: 'energy',
      priority: 100,
      title: 'Add your first prospects and log outreach',
      evidence: 'Insufficient data to compute funnel rates, cycle times, or win rates yet.',
      sampleSize: 0,
      confidence: 'low',
      href: '#work',
      actionLabel: 'Open Work',
    });
  }

  recommendations.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  return {
    generatedAt: now,
    today,
    includeTest,
    hiddenTestCount,
    funnel,
    stageAging: {
      byStage,
      overallAvgDays: avg(allAges),
      overallMedianDays: median(allAges),
      missingDateCount,
      oldest: datedOldest.slice(0, 5),
      basisNote: 'Measured from found date (per-stage timestamps are not stored).',
    },
    followups: {
      overdueCount,
      dueTodayCount,
      items: allFollowups.slice(0, 10),
    },
    proposals: {
      total: proposals.length,
      draft: pDraft,
      changesRequested: pChanges,
      approved: pApproved,
      sent: pSent,
      approvedOrSent: approvedOrSentProposals.length,
      wonCount: wonProposals.length,
      winRate: propWin.rate,
      winRateSmallSample: propWin.smallSample,
      winRateStatus: propWin.status,
      avgValueCents,
      openPipelineCents,
    },
    revenue: {
      collectedCents,
      collectedCount,
      outstandingCents: outstandingInvCents,
      outstandingCount,
      overdueCents,
      overdueCount: overdueInvoices.length,
      draftCents,
      draftCount: draftInvoicesList.length,
      byCurrency: (()=>{const m=new Map<string,any>();for(const inv of invoices as any[]){if(inv.status==='void')continue;const c=inv.currency??'USD';const g=m.get(c)||{currency:c,collectedMinor:0,outstandingMinor:0,count:0};g.count++;if(inv.status==='paid')g.collectedMinor+=inv.amountCents;if(inv.status==='sent')g.outstandingMinor+=inv.amountCents;m.set(c,g)}return [...m.values()]})(),
      goal: goalReport,
    },
    cycles,
    breakdowns,
    messaging,
    jobs: {
      total: jobs.length,
      openCount: openJobs.length,
      byStatus,
      byPhase,
      blockedJobs,
      qaJobs,
      overdueJobs,
    },
    audits,
    recommendations,
  };
}
