// 3.4.6: Invoice-only pure verified-fact auto-fill mapper.
// Kept isolated from dashboard-only modules (ops.ts, dashboard-taps.ts, prospect-note.ts)
// and runtime invoicing-model.ts so Invoicing stays lightweight.
import type { Prospect } from './dashboard-model.ts';
import type { ClientOption, LineItem, ReadyProject } from './invoicing-model.ts';
import type { Currency } from './intl.ts';
import type { JobFull } from './job.ts';
import type { ProposalDraft } from './proposal.ts';

export interface InvoiceAutofillResult<T> {
  values: T;
  sources: Record<string, string>;
  unknowns: string[];
  summary: string | null;
}

export interface InvoiceAutofill {
  client: string;
  projectKey: string;
  projectTitle: string;
  description: string;
  amountCents: number | null;
  lineItems: LineItem[];
  issuedDate: string;
  dueDate: string;
  notes: string;
  currency: Currency;
  country: string;
  timezone: string;
  language: string;
  phoneCode: string;
  addressCountry: string;
  asyncNote: string;
}

const SPRINT_LABEL: Record<string, string> = {
  discovery: 'Discovery Sprint',
  design: 'Design Sprint',
  launch: 'Launch Sprint',
  marketing: 'Marketing Strategy (internal/unconfirmed)',
};

const addDaysUtc = (day: string, delta: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};

const summaryOf = (label: string, filled: number, unknowns: string[]): string | null => {
  if (!filled) return null;
  const unk = unknowns.length ? ` · blank (unknown): ${unknowns.join(', ')}` : '';
  return `Auto-filled ${filled} ${filled === 1 ? 'field' : 'fields'} from ${label}${unk} (edit optional)`;
};

export function autofillInvoice(opts: {
  ready?: ReadyProject | null;
  clientOption?: ClientOption | null;
  prospect?: Prospect | null;
  job?: JobFull['job'] | null;
  proposal?: ProposalDraft | null;
  today: string;
}): InvoiceAutofillResult<InvoiceAutofill> {
  const { ready, clientOption, prospect, job, proposal, today } = opts;
  const sources: Record<string, string> = {};
  const unknowns: string[] = [];

  const client = (job?.client || ready?.client || clientOption?.name || prospect?.name || proposal?.company || proposal?.clientName || '').trim();
  if (client) sources.client = job ? 'linked job' : ready ? 'ready item' : clientOption ? `linked ${clientOption.source}` : prospect ? 'prospect record' : 'linked proposal';

  const projectKey = ready?.projectKey ?? clientOption?.projectKey ?? '';
  if (projectKey) sources.projectKey = 'linked project';

  const sprintName = job ? SPRINT_LABEL[job.sprint] ?? job.sprint
    : clientOption?.sprint ? SPRINT_LABEL[clientOption.sprint] ?? clientOption.sprint
    : proposal ? SPRINT_LABEL[proposal.sprint] ?? proposal.sprint
    : '';
  const projectTitle = (ready?.projectTitle || clientOption?.projectTitle || (sprintName && client ? `${sprintName} for ${client}` : '')).trim();
  if (projectTitle) sources.projectTitle = ready ? 'ready item' : clientOption?.projectTitle ? 'linked project' : 'linked sprint';

  const fullPrice = job?.priceCents ?? clientOption?.priceCents ?? proposal?.priceCents ?? null;
  const amountCents = ready?.amountCents ?? (fullPrice ? Math.floor(fullPrice / 2) : null);
  if (ready?.amountCents != null) sources.amountCents = 'ready item';
  else if (fullPrice) sources.amountCents = '50% split from linked record';
  else unknowns.push('amount');

  const description = ready?.projectTitle
    || (sprintName ? `${sprintName} deposit (50% upfront to reserve your sprint slot)` : '');
  if (description) sources.description = ready ? 'ready item' : 'linked sprint';
  else unknowns.push('description');

  const netDays = job || proposal || ready?.source === 'job' || clientOption?.source === 'job' ? 7 : 14;
  const dueDate = addDaysUtc(today, netDays);

  const pick = (k: string, vals: (string | null | undefined)[], labels: string[]): string => {
    for (let i = 0; i < vals.length; i++) {
      const v = (vals[i] ?? '').trim();
      if (v) { sources[k] = labels[i]; return v; }
    }
    return '';
  };
  const labels = ['linked job', 'linked client', 'linked proposal', 'prospect record'];
  const country = pick('country', [job?.country, clientOption?.country, proposal?.country, prospect?.country], labels);
  const timezone = pick('timezone', [job?.timezone, clientOption?.timezone, proposal?.timezone, prospect?.timezone], labels) || 'America/New_York';
  const language = pick('language', [job?.language, clientOption?.language, proposal?.language, prospect?.language], labels) || 'en';
  const phoneCode = pick('phoneCode', [job?.phoneCode, clientOption?.phoneCode, proposal?.phoneCode, prospect?.phoneCode], labels);
  const addressCountry = pick('addressCountry', [job?.addressCountry, clientOption?.addressCountry, proposal?.addressCountry, prospect?.addressCountry], labels);
  const asyncNote = pick('asyncNote', [job?.asyncNote, clientOption?.asyncNote, proposal?.asyncNote, prospect?.asyncNote], labels);
  const currency: Currency = (job?.currency ?? clientOption?.currency ?? proposal?.currency ?? prospect?.currency ?? 'USD') as Currency;
  if (job?.currency || clientOption?.currency || proposal?.currency || prospect?.currency) {
    sources.currency = 'linked record';
  }

  const lineItems: LineItem[] = [{
    description: description || projectTitle || '',
    qty: 1,
    rateCents: amountCents ?? 0,
  }];

  const hasSource = Boolean(ready || clientOption || prospect || job || proposal);
  const sourceLabel = job ? 'linked job' : ready ? 'ready item' : clientOption ? `linked ${clientOption.source}` : proposal ? 'linked proposal' : 'prospect record';
  return {
    values: {
      client, projectKey, projectTitle, description, amountCents, lineItems,
      issuedDate: today, dueDate, notes: '50% upfront / 50% on delivery via Stripe Invoicing, due within 7 days. Optional $99/month Care Plan is billed separately via automatic Stripe Subscription (cancel with at least 7 days notice); self-managed is $0/month.', currency, country, timezone, language, phoneCode, addressCountry, asyncNote,
    },
    sources,
    unknowns,
    summary: hasSource ? summaryOf(sourceLabel, Object.keys(sources).length, unknowns) : null,
  };
}
