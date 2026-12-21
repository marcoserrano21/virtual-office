// Pure CSV export module (Feature A). Shared by Dashboard, Invoicing and unit tests.
// Uses only pure types/helpers with explicit .ts extensions so plain Node with
// --experimental-transform-types can import and test it directly.
//
// Security & hygiene:
// - UTF-8 BOM for Excel, CRLF line endings, RFC 4180 quoting.
// - Formula-injection guard: prefix cells starting with = + - @ tab CR with '.
// - Never exports paymentLink, payRef, tokens, passwords, or other secret-ish fields.
// - Excludes test/MOCK rows by default; pass includeTest: true to include them.
import type { Communication, Prospect, Scorecard } from './dashboard-model.ts';
import type { Tap } from './dashboard-taps.ts';
import type { InvoiceFact, MessageSend } from './ops.ts';
import type { JobFull } from './job.ts';
import type { ProposalDraft } from './proposal.ts';
import type { Agreement } from './agreement.ts';
import type { Invoice } from './invoicing-model.ts';
import type { ActivityEntry } from './activity-log.ts';

const ET_DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const etDay = (ms: number): string => ET_DAY_FMT.format(ms);
function weekOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const dow = new Date(utc).getUTCDay();
  return new Date(utc - ((dow + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
}

export const UTF8_BOM = '\uFEFF';
export const CSV_ENTITIES = ['prospects', 'jobs', 'messages', 'activity', 'invoices', 'scorecards'] as const;
export type CsvEntity = (typeof CSV_ENTITIES)[number];

export interface CsvFile {
  entity: CsvEntity;
  filename: string;
  csv: string;
  rowCount: number;
}

export interface CsvExportOptions {
  now: number;
  includeTest?: boolean;
}

/** Match MOCK/test markers in user/fixture text. Shared with src/insights.ts. */
export function isMockText(...vals: (string | null | undefined)[]): boolean {
  for (const v of vals) {
    if (!v) continue;
    if (/\bMOCK\b/i.test(v)) return true;
    if (/^\s*\[?TEST\]?(?:[\s:_-]|$)/i.test(v)) return true;
    if (/\bTEST\s*#?\d+\b/i.test(v)) return true;
  }
  return false;
}

/** True when a row is explicitly flagged test or carries MOCK/test text markers. */
export function isMockOrTest(opts: { test?: boolean; text?: (string | null | undefined)[] }): boolean {
  return opts.test === true || isMockText(...(opts.text ?? []));
}

/**
 * Quote when needed, double inner quotes, and defuse spreadsheet formulas
 * starting with =, +, -, @, tab, or CR.
 */
export function csvCell(v: string | number | boolean | null | undefined): string {
  let s = v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Build a UTF-8 BOM + CRLF RFC 4180 CSV document. */
export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[],
): string {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ];
  return UTF8_BOM + lines.join('\r\n') + '\r\n';
}

/** Eastern-time dated filename: serrano-<entity>-YYYY-MM-DD.csv. */
export function csvFilename(entity: CsvEntity, now: number): string {
  return `serrano-${entity}-${etDay(now)}.csv`;
}

function testProspectKeySet(prospects: readonly Prospect[] | undefined): Set<string> {
  const keys = new Set<string>();
  if (!prospects) return keys;
  for (const p of prospects) {
    if (isMockOrTest({ test: p.test, text: [p.name, p.source] })) {
      keys.add(`prospect:${p.id}`);
    }
  }
  return keys;
}

function testJobKeySet(jobs: readonly JobFull[] | undefined, badProspectKeys: Set<string>): Set<string> {
  const keys = new Set<string>();
  if (!jobs) return keys;
  for (const j of jobs) {
    if (j.job.test === true || isMockOrTest({ text: [j.job.client] }) || (j.job.prospectKey && badProspectKeys.has(j.job.prospectKey))) {
      keys.add(`job:${j.job.id}`);
    }
  }
  return keys;
}

function centsToUsd(cents: number): string {
  return (Math.round(cents) / 100).toFixed(2);
}

function isoOrEmpty(ms: number | null | undefined): string {
  return typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

// ---------- entity builders ----------

export const PROSPECTS_CSV_HEADERS = [
  'id', 'name', 'area', 'status', 'confidence', 'found', 'by', 'website', 'contact',
  'next_step', 'next_step_due', 'logged', 'source', 'note', 'test','country','timezone','currency','language','phone_code','address_country','async_note',
] as const;

export function buildProspectsCsv(prospects: readonly Prospect[], opts: CsvExportOptions): CsvFile {
  const includeTest = opts.includeTest === true;
  const rows = prospects
    .filter((p) => includeTest || !isMockOrTest({ test: p.test, text: [p.name, p.source] }))
    .map((p) => [
      p.id, p.name, p.area ?? '', p.status, p.confidence ?? '', p.found ?? '', p.by ?? '',
      p.website ?? '', p.contact ?? '', p.nextStep ?? '', p.nextStepDue ?? '',
      p.logged ?? '', p.source ?? '', p.note ?? '', p.test, p.country??'',p.timezone??'',p.currency??'USD',p.language??'en',p.phoneCode??'',p.addressCountry??'',p.asyncNote??'',
    ]);
  return {
    entity: 'prospects',
    filename: csvFilename('prospects', opts.now),
    csv: toCsv(PROSPECTS_CSV_HEADERS, rows),
    rowCount: rows.length,
  };
}

export const JOBS_CSV_HEADERS = [
  'id', 'client', 'sprint', 'phase', 'status', 'price_usd', 'start_date', 'due_date',
  'prospect_key', 'proposal_id', 'agreement_status', 'tasks_done', 'tasks_total',
  'deliverables_approved', 'deliverables_total', 'handoff_status', 'invoices_count',
  'created_at', 'updated_at','country','timezone','currency','language','phone_code','address_country','async_note','price_minor',
] as const;

export function buildJobsCsv(
  jobs: readonly JobFull[],
  opts: CsvExportOptions & { prospects?: readonly Prospect[] },
): CsvFile {
  const includeTest = opts.includeTest === true;
  const badProspects = testProspectKeySet(opts.prospects);
  const rows = jobs
    .filter((j) => includeTest || !(j.job.test === true || isMockOrTest({ text: [j.job.client] }) || (j.job.prospectKey && badProspects.has(j.job.prospectKey))))
    .map((j) => {
      const tasksDone = j.tasks.filter((t) => t.status === 'done').length;
      const delivApproved = j.deliverables.filter((d) => d.status === 'Approved' || d.status === 'Delivered').length;
      const handoffStatus = j.handoffs[0]?.status ?? '';
      return [
        j.job.id, j.job.client, j.job.sprint, j.job.phase, j.job.status,
        centsToUsd(j.job.priceCents), j.job.startDate, j.job.dueDate,
        j.job.prospectKey ?? '', j.job.proposalId ?? '', j.agreement?.status ?? '',
        tasksDone, j.tasks.length, delivApproved, j.deliverables.length,
        handoffStatus, j.invoices.filter((i) => !i.deletedAt).length,
        isoOrEmpty(j.job.createdAt), isoOrEmpty(j.job.updatedAt), j.job.country??'',j.job.timezone??'',j.job.currency??'USD',j.job.language??'en',j.job.phoneCode??'',j.job.addressCountry??'',j.job.asyncNote??'',j.job.priceCents,
      ];
    });
  return {
    entity: 'jobs',
    filename: csvFilename('jobs', opts.now),
    csv: toCsv(JOBS_CSV_HEADERS, rows),
    rowCount: rows.length,
  };
}

export const MESSAGES_CSV_HEADERS = [
  'record_type', 'id', 'key', 'title', 'who', 'channel', 'status', 'logged',
  'updated', 'sent_date', 'reply_due', 'template', 'by', 'source', 'test',
  'send_kind', 'outcome', 'body',
] as const;

export function buildMessagesCsv(
  comms: readonly Communication[],
  sends: readonly MessageSend[],
  opts: CsvExportOptions & { prospects?: readonly Prospect[]; jobs?: readonly JobFull[]; includeSampleSends?: boolean },
): CsvFile {
  const includeTest = opts.includeTest === true;
  const includeSampleSends = opts.includeSampleSends === true;
  const badProspects = testProspectKeySet(opts.prospects);
  const badJobs = testJobKeySet(opts.jobs, badProspects);
  const badComms = new Set<string>();
  for (const c of comms) {
    if (isMockOrTest({ test: c.test, text: [c.title, c.who, c.source] })) {
      badComms.add(`comm:${c.id}`);
    }
  }

  const latestSendByKey = new Map<string, MessageSend>();
  for (const s of sends) {
    const prev = latestSendByKey.get(s.key);
    if (!prev || s.createdAt > prev.createdAt || (s.createdAt === prev.createdAt && s.id > prev.id)) {
      latestSendByKey.set(s.key, s);
    }
  }

  const exportedCommKeys = new Set<string>();
  const rows: (string | number | boolean | null | undefined)[][] = [];

  for (const c of comms) {
    const key = `comm:${c.id}`;
    if (!includeTest && badComms.has(key)) continue;
    exportedCommKeys.add(key);
    const send = latestSendByKey.get(key);
    rows.push([
      'communication', c.id, key, c.title, c.who ?? '',
      send?.channel ?? c.channel ?? '', c.status, c.logged ?? '',
      c.updated ?? '', send?.sentDate ?? '', send?.replyDue ?? '',
      send?.template ?? '', c.by ?? '', c.source ?? '', c.test,
      send?.sendKind ?? '', send?.outcome ?? '', send?.body ?? '',
    ]);
  }

  const prospectsByKey = new Map((opts.prospects ?? []).map((p) => [`prospect:${p.id}`, p.name]));
  const jobsByKey = new Map((opts.jobs ?? []).map((j) => [`job:${j.job.id}`, j.job.client]));
  const sortedSends = [...sends].sort((a, b) => a.sentDate.localeCompare(b.sentDate) || a.id - b.id);
  for (const s of sortedSends) {
    if (exportedCommKeys.has(s.key)) continue;
    const isSample = badComms.has(s.key) || badProspects.has(s.key) || badJobs.has(s.key);
    if (!includeTest && !includeSampleSends && isSample) continue;
    const who = s.recipient ?? prospectsByKey.get(s.key) ?? jobsByKey.get(s.key) ?? '';
    const statusLabel = s.sendKind === 'reply' ? 'Reply' : s.sendKind === 'actually-sent' ? 'Actually sent' : 'Sent';
    rows.push([
      'logged_send', s.id, s.key, '', who, s.channel, statusLabel, s.sendKind ?? 'log-as-sent',
      s.sentDate, s.sentDate, s.replyDue, s.template ?? '', 'Marco', 'Logged in dashboard', isSample,
      s.sendKind ?? 'log-as-sent', s.outcome ?? '', s.body ?? '',
    ]);
  }

  return {
    entity: 'messages',
    filename: csvFilename('messages', opts.now),
    csv: toCsv(MESSAGES_CSV_HEADERS, rows),
    rowCount: rows.length,
  };
}

// Deliberately excludes paymentLink, payRef, notes-free secrets, tokens, and passwords.
export const INVOICES_CSV_HEADERS = [
  'id', 'number', 'client', 'status', 'amount_usd', 'amount_cents', 'issued_date',
  'due_date', 'paid_date', 'project_title', 'description', 'pay_method', 'job_id', 'created_at','currency','country','timezone','language','phone_code','address_country','tax_note','payment_note','amount_minor',
] as const;

export function buildInvoicesCsv(
  invoices: readonly (Invoice | InvoiceFact)[],
  opts: CsvExportOptions,
): CsvFile {
  const includeTest = opts.includeTest === true;
  const today = etDay(opts.now);
  const rows = [...invoices]
    .sort((a, b) => a.id - b.id)
    .filter((inv) => {
      if ('deletedAt' in inv && inv.deletedAt) return false;
      if (includeTest) return true;
      const notes = 'notes' in inv ? inv.notes : null;
      return inv.test !== true && !isMockOrTest({ text: [inv.client, inv.number, notes] });
    })
    .map((inv) => {
      const dispStatus = inv.status === 'sent' && inv.dueDate < today ? 'overdue' : inv.status;
      const projectTitle = 'projectTitle' in inv ? (inv.projectTitle ?? '') : '';
      const description = 'description' in inv ? inv.description : '';
      const payMethod = 'payMethod' in inv ? (inv.payMethod ?? '') : '';
      const jobId = 'jobId' in inv && inv.jobId !== null ? inv.jobId : '';
      return [
        inv.id, inv.number, inv.client, dispStatus,
        centsToUsd(inv.amountCents), inv.amountCents,
        inv.issuedDate, inv.dueDate, inv.paidDate ?? '',
        projectTitle, description, payMethod, jobId,
        isoOrEmpty(inv.createdAt), (inv as any).currency??'USD',(inv as any).country??'',(inv as any).timezone??'',(inv as any).language??'en',(inv as any).phoneCode??'',(inv as any).addressCountry??'',(inv as any).taxNote??'',(inv as any).paymentNote??'',inv.amountCents,
      ];
    });
  return {
    entity: 'invoices',
    filename: csvFilename('invoices', opts.now),
    csv: toCsv(INVOICES_CSV_HEADERS, rows),
    rowCount: rows.length,
  };
}

export const SCORECARDS_CSV_HEADERS = [
  'row_type', 'week', 'prospects', 'messages_sent', 'proposals', 'proposals_approved',
  'agreements_accepted', 'jobs_started', 'deliverables_approved', 'paid_usd',
  'paid_cents', 'hours_logged', 'blocker', 'next',
] as const;

export interface ScorecardExportInput {
  prospects: readonly Prospect[];
  proposals: readonly ProposalDraft[];
  agreements: readonly Agreement[];
  jobs: readonly JobFull[];
  invoices: readonly InvoiceFact[];
  taps: readonly Tap[];
  sends: readonly MessageSend[];
  legacyScorecards?: readonly Scorecard[];
}

export function buildScorecardsCsv(input: ScorecardExportInput, opts: CsvExportOptions): CsvFile {
  const includeTest = opts.includeTest === true;
  const badProspects = testProspectKeySet(input.prospects);
  const badJobs = testJobKeySet(input.jobs, badProspects);

  const prospectsForAuto = includeTest
    ? input.prospects.map((p) => ({ found: p.found, test: false }))
    : input.prospects.filter((p) => !isMockOrTest({ test: p.test, text: [p.name, p.source] })).map((p) => ({ found: p.found, test: false }));

  const proposalsForAuto = includeTest
    ? input.proposals
    : input.proposals.filter((p) => !isMockOrTest({ text: [p.clientName, p.projectName] }) && !badProspects.has(p.prospectKey));

  const agreementsForAuto = includeTest
    ? input.agreements
    : input.agreements.filter((a) => !isMockOrTest({ text: [a.client] }) && !badProspects.has(a.prospectKey));

  const jobsForAuto = includeTest
    ? input.jobs
    : input.jobs.filter((j) => !badJobs.has(`job:${j.job.id}`));

  const invoicesForAuto = includeTest
    ? input.invoices
    : input.invoices.filter((inv) => inv.test !== true && !isMockOrTest({ text: [inv.client, inv.number] }));

  const sendsForAuto = includeTest
    ? input.sends
    : input.sends.filter((s) => !badProspects.has(s.key) && !badJobs.has(s.key));

  const tapsForAuto = includeTest
    ? input.taps
    : input.taps.filter((t) => !badProspects.has(t.key) && !isMockOrTest({ text: [t.title] }));

  const thisWeek = weekOf(etDay(opts.now));
  const autoWeeks: { week: string; prospects: number; sent: number; proposals: number; proposalsApproved: number; agreementsAccepted: number; jobsStarted: number; deliverablesApproved: number; paidCents: number; hours: number }[] = [];
  const byWeek = new Map<string, (typeof autoWeeks)[number]>();
  for (let i = 0; i < 12; i++) {
    const [y, m, d] = thisWeek.split('-').map(Number);
    const week = new Date(Date.UTC(y, m - 1, d - i * 7)).toISOString().slice(0, 10);
    const w = { week, prospects: 0, sent: 0, proposals: 0, proposalsApproved: 0, agreementsAccepted: 0, jobsStarted: 0, deliverablesApproved: 0, paidCents: 0, hours: 0 };
    autoWeeks.push(w);
    byWeek.set(week, w);
  }
  const at = (ms: number | null | undefined) => (ms ? byWeek.get(weekOf(etDay(ms))) : undefined);
  const on = (day: string | null | undefined) => (day ? byWeek.get(weekOf(day)) : undefined);
  for (const p of prospectsForAuto) { const w = on(p.found); if (w) w.prospects++; }
  for (const s of sendsForAuto) { const w = on(s.sentDate); if (w) w.sent++; }
  for (const t of tapsForAuto) {
    if (t.undoneAt) continue;
    if (t.kind === 'sent') { const w = at(t.at); if (w) w.sent++; }
    if (t.kind === 'hours' && t.value && 'hours' in t.value) { const w = on(t.value.week); if (w) w.hours += t.value.hours; }
  }
  for (const p of proposalsForAuto) {
    const w = at(p.createdAt); if (w) w.proposals++;
    if (p.status === 'approved' || p.status === 'sent') { const a = at(p.updatedAt ?? p.createdAt); if (a) a.proposalsApproved++; }
  }
  for (const a of agreementsForAuto) if (a.status === 'accepted') { const w = on(a.acceptedDate) ?? at(a.updatedAt); if (w) w.agreementsAccepted++; }
  for (const j of jobsForAuto) {
    const w = at(j.job.createdAt); if (w) w.jobsStarted++;
    for (const d of j.deliverables) if (d.status === 'Approved' || d.status === 'Delivered') { const x = at(d.updatedAt); if (x) x.deliverablesApproved++; }
  }
  for (const inv of invoicesForAuto) if (inv.status === 'paid' && inv.paidDate) { const w = on(inv.paidDate); if (w) w.paidCents += inv.amountCents; }

  const rows: (string | number | boolean | null | undefined)[][] = autoWeeks.map((w) => [
    'auto', w.week, w.prospects, w.sent, w.proposals, w.proposalsApproved,
    w.agreementsAccepted, w.jobsStarted, w.deliverablesApproved,
    centsToUsd(w.paidCents), w.paidCents, w.hours, '', '',
  ]);

  for (const c of input.legacyScorecards ?? []) {
    const revTotal = c.funnel.revenue.week ?? c.funnel.revenue.total;
    const paidCents = typeof revTotal === 'number' ? Math.round(revTotal * 100) : '';
    const paidUsd = typeof revTotal === 'number' ? revTotal.toFixed(2) : '';
    rows.push([
      'legacy', c.week,
      c.funnel.prospects.week ?? '', c.funnel.sent.week ?? '',
      c.funnel.proposals.week ?? '', '', c.funnel.clients.week ?? '',
      '', c.funnel.delivered.week ?? '',
      paidUsd, paidCents, c.hours.used ?? '',
      c.blocker ?? '', c.next ?? '',
    ]);
  }

  return {
    entity: 'scorecards',
    filename: csvFilename('scorecards', opts.now),
    csv: toCsv(SCORECARDS_CSV_HEADERS, rows),
    rowCount: rows.length,
  };
}


export const ACTIVITY_CSV_HEADERS = [
  'id','date','time','type','title','channel','related_key','related_label','status',
  'link','preview_url','preview_note','response','details','sample','created_at','updated_at',
] as const;
export function buildActivityCsv(entries: readonly ActivityEntry[], opts: CsvExportOptions): CsvFile {
  const rows = entries
    .filter((e) => !e.deletedAt && (opts.includeTest || !isMockOrTest({ test: e.test, text: [e.title] })))
    .map((e) => [e.id,e.date,e.time,e.type,e.title,e.channel,e.relatedKey,e.relatedLabel,e.status,
      e.link,e.previewUrl,e.previewNote,e.response,e.details,e.test,isoOrEmpty(e.createdAt),isoOrEmpty(e.updatedAt)]);
  return { entity: 'activity', filename: csvFilename('activity', opts.now), csv: toCsv(ACTIVITY_CSV_HEADERS, rows), rowCount: rows.length };
}

export interface AllExportInput {
  prospects: readonly Prospect[];
  jobs: readonly JobFull[];
  communications: readonly Communication[];
  sends: readonly MessageSend[];
  invoices: readonly (Invoice | InvoiceFact)[];
  proposals: readonly ProposalDraft[];
  agreements: readonly Agreement[];
  taps: readonly Tap[];
  legacyScorecards?: readonly Scorecard[];
  activity?: readonly ActivityEntry[];
}

export function buildAllCsvs(input: AllExportInput, opts: CsvExportOptions): CsvFile[] {
  return [
    buildProspectsCsv(input.prospects, opts),
    buildJobsCsv(input.jobs, { ...opts, prospects: input.prospects }),
    buildMessagesCsv(input.communications, input.sends, { ...opts, prospects: input.prospects, jobs: input.jobs }),
    buildActivityCsv(input.activity ?? [], opts),
    buildInvoicesCsv(input.invoices, opts),
    buildScorecardsCsv({
      prospects: input.prospects,
      proposals: input.proposals,
      agreements: input.agreements,
      jobs: input.jobs,
      invoices: input.invoices,
      taps: input.taps,
      sends: input.sends,
      legacyScorecards: input.legacyScorecards,
    }, opts),
  ];
}

// ---------- browser download helpers (DOM-guarded for Node tests) ----------

export function downloadCsv(file: Pick<CsvFile, 'filename' | 'csv'>): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  const blob = new Blob([file.csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function downloadAllCsvs(files: readonly Pick<CsvFile, 'filename' | 'csv'>[], staggerMs = 150): void {
  files.forEach((file, i) => {
    if (i === 0) downloadCsv(file);
    else setTimeout(() => { downloadCsv(file); }, i * staggerMs);
  });
}
