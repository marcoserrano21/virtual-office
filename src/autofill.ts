// 3.4.6: Pure verified-fact auto-fill mappers across Prospect, Job, Proposal,
// Invoice, Message, Notes, and Handoff. Uses only verified linked record fields
// and structured prospect notes (parseProspectNote). Uses canonical v5.4 locked
// prices (Discovery $600 / $400 founding first-3, Design $1,500, Launch $900,
// Marketing Strategy unconfirmed = null). Unknowns are left blank and listed —
// never invented. Zero DOM, shared by Dashboard, Invoicing, and Node tests.
import type { Communication, Prospect } from './dashboard-model.ts';
import type { Currency } from './intl.ts';
import type { JobFull, JobSprint } from './job.ts';
import { renderTemplate, SEND_CHANNELS, type TemplateId } from './ops.ts';
import type { ProposalDraft } from './proposal.ts';
import { parseProspectNote, type StructuredProspectNote } from './prospect-note.ts';
export { autofillInvoice, type InvoiceAutofill } from './autofill-invoice.ts';

export interface AutofillResult<T> {
  values: T;
  sources: Record<string, string>;
  unknowns: string[];
  summary: string | null;
}

/** Canonical Serrano Signal v5.4 locked prices (cents). Marketing Strategy is unconfirmed = null. */
export function v52LockedPriceCents(sprint: string | null | undefined, founding = false): number | null {
  if (sprint === 'discovery') return founding ? 40000 : 60000;
  if (sprint === 'design') return 150000;
  if (sprint === 'launch') return 90000;
  return null;
}

export function detectSprintFromOffer(offerText: string | null | undefined): {
  sprint: 'discovery' | 'design' | 'launch' | null;
  foundingHint: boolean;
} {
  const s = (offerText ?? '').toLowerCase();
  if (!s.trim()) return { sprint: null, foundingHint: false };
  const foundingHint = /\bfounding\b|\$400\b/.test(s);
  if (/\bdesign sprint\b/.test(s)) return { sprint: 'design', foundingHint: false };
  if (/\blaunch sprint\b/.test(s)) return { sprint: 'launch', foundingHint: false };
  if (/\bdiscovery sprint\b|\bdiscovery\b/.test(s)) return { sprint: 'discovery', foundingHint };
  return { sprint: null, foundingHint };
}

const SPRINT_LABEL: Record<string, string> = {
  discovery: 'Discovery Sprint',
  design: 'Design Sprint',
  launch: 'Launch Sprint',
  marketing: 'Marketing Strategy (internal/unconfirmed)',
};

const firstNonEmptyLine = (raw: string | null | undefined): string => {
  if (!raw) return '';
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const t = line.replace(/^[-*•]\s*/, '').trim();
    if (t) return t.slice(0, 200);
  }
  return '';
};

const summaryOf = (label: string, filled: number, unknowns: string[]): string | null => {
  if (!filled) return null;
  const unk = unknowns.length ? ` · blank (unknown): ${unknowns.join(', ')}` : '';
  return `Auto-filled ${filled} ${filled === 1 ? 'field' : 'fields'} from ${label}${unk} (edit optional)`;
};

// ---------- 1. Prospect ----------
export interface ProspectAutofill {
  name: string;
  area: string;
  status: string;
  confidence: string;
  website: string;
  contact: string;
  nextStep: string;
  nextStepDue: string;
  note: string;
  country: string;
  timezone: string;
  currency: Currency;
  language: string;
  phoneCode: string;
  addressCountry: string;
  asyncNote: string;
  test: boolean;
}

export function autofillProspect(existing?: Partial<Prospect> | null): AutofillResult<ProspectAutofill> {
  const p = existing ?? null;
  const sources: Record<string, string> = {};
  const unknowns: string[] = [];
  const take = (k: string, val: string | null | undefined, label: string): string => {
    const clean = (val ?? '').trim();
    if (clean) { sources[k] = label; return clean; }
    return '';
  };
  const values: ProspectAutofill = {
    name: take('name', p?.name, 'prospect record'),
    area: take('area', p?.area, 'prospect record'),
    status: p?.status ?? 'New',
    confidence: p?.confidence ?? '',
    website: take('website', p?.website, 'prospect record'),
    contact: take('contact', p?.contact, 'prospect record'),
    nextStep: take('nextStep', p?.nextStep, 'prospect record'),
    nextStepDue: take('nextStepDue', p?.nextStepDue, 'prospect record'),
    note: take('note', p?.note, 'prospect record'),
    country: take('country', p?.country, 'prospect record'),
    timezone: take('timezone', p?.timezone, 'prospect record'),
    currency: (p?.currency as Currency) ?? 'USD',
    language: take('language', p?.language, 'prospect record'),
    phoneCode: take('phoneCode', p?.phoneCode, 'prospect record'),
    addressCountry: take('addressCountry', p?.addressCountry, 'prospect record'),
    asyncNote: take('asyncNote', p?.asyncNote, 'prospect record'),
    test: p?.test === true,
  };
  if (p) {
    if (!values.contact) unknowns.push('contact');
    if (!values.website) unknowns.push('website');
    if (!values.nextStep) unknowns.push('next step');
  }
  const filled = Object.keys(sources).length;
  return { values, sources, unknowns, summary: p ? summaryOf('prospect record', filled, unknowns) : null };
}

// ---------- 2. Proposal ----------
export interface ProposalAutofill {
  clientName: string;
  company: string;
  projectName: string;
  sprint: 'discovery' | 'design' | 'launch';
  foundingHint: boolean;
  lockedPriceCents: number | null;
  coreProblem: string;
  problemDetail: string;
  operationalOutcome: string;
  country: string;
  timezone: string;
  currency: Currency;
  language: string;
  phoneCode: string;
  addressCountry: string;
  asyncNote: string;
}

export function autofillProposal(
  prospect: Prospect | null | undefined,
  noteText?: string | null,
): AutofillResult<ProposalAutofill> {
  const n = parseProspectNote(noteText);
  const sources: Record<string, string> = {};
  const unknowns: string[] = [];

  const detected = detectSprintFromOffer(n.offer);
  const sprint = detected.sprint ?? 'discovery';
  if (detected.sprint) sources.sprint = 'structured Offer note';

  const contact = (prospect?.contact ?? '').trim();
  const biz = (prospect?.name ?? '').trim();
  const clientName = contact || biz;
  if (contact) sources.clientName = 'prospect contact';
  else if (biz) sources.clientName = 'prospect name';

  if (biz) sources.company = 'prospect record';
  const projectName = biz ? `${biz} ${SPRINT_LABEL[sprint]}` : '';
  if (projectName) sources.projectName = 'prospect + sprint';

  const coreProblem = firstNonEmptyLine(n.evidence) || firstNonEmptyLine(prospect?.note);
  if (n.evidence && firstNonEmptyLine(n.evidence)) sources.coreProblem = 'structured Evidence note';
  else if (prospect?.note && firstNonEmptyLine(prospect.note)) sources.coreProblem = 'prospect note';
  else unknowns.push('core problem');

  const detailParts = [n.evidence, n.context, n.legacy].map((s) => s.trim()).filter(Boolean);
  const problemDetail = detailParts.length ? detailParts.join('\n\n') : (prospect?.note ?? '').trim();
  if (detailParts.length) sources.problemDetail = 'structured notes';
  else if (problemDetail) sources.problemDetail = 'prospect note';

  const operationalOutcome = n.success.trim();
  if (operationalOutcome) sources.operationalOutcome = 'structured Success check note';
  else unknowns.push('outcomes/metrics');

  const takeIntl = (k: keyof ProposalAutofill & keyof Prospect, val: string | null | undefined) => {
    const clean = (val ?? '').trim();
    if (clean) { sources[k] = 'prospect record'; return clean; }
    return '';
  };

  const values: ProposalAutofill = {
    clientName,
    company: biz,
    projectName,
    sprint,
    foundingHint: detected.foundingHint,
    // Never auto-check foundingConfirmed — Marco must explicitly confirm a founding slot.
    lockedPriceCents: v52LockedPriceCents(sprint, false),
    coreProblem,
    problemDetail,
    operationalOutcome,
    country: takeIntl('country', prospect?.country),
    timezone: takeIntl('timezone', prospect?.timezone),
    currency: (prospect?.currency as Currency) ?? 'USD',
    language: takeIntl('language', prospect?.language),
    phoneCode: takeIntl('phoneCode', prospect?.phoneCode),
    addressCountry: takeIntl('addressCountry', prospect?.addressCountry),
    asyncNote: takeIntl('asyncNote', prospect?.asyncNote),
  };

  const filled = Object.keys(sources).length;
  return {
    values,
    sources,
    unknowns,
    summary: prospect ? summaryOf(n.evidence || n.context || n.offer ? 'prospect & structured notes' : 'prospect record', filled, unknowns) : null,
  };
}

// ---------- 3. Job ----------
export interface JobAutofill {
  client: string;
  prospectKey: string;
  sprint: JobSprint;
  priceCents: number | null;
  startDate: string;
  test: boolean;
  country: string;
  timezone: string;
  currency: Currency;
  language: string;
  phoneCode: string;
  addressCountry: string;
  asyncNote: string;
}

export function autofillJob(opts: {
  prospect?: Prospect | null;
  proposal?: ProposalDraft | null;
  noteText?: string | null;
  today: string;
}): AutofillResult<JobAutofill> {
  const { prospect, proposal, noteText, today } = opts;
  const n = parseProspectNote(noteText);
  const sources: Record<string, string> = {};
  const unknowns: string[] = [];

  const detected = detectSprintFromOffer(n.offer);
  const sprint: JobSprint = (proposal?.sprint ?? detected.sprint ?? 'discovery') as JobSprint;
  if (proposal?.sprint) sources.sprint = 'linked proposal';
  else if (detected.sprint) sources.sprint = 'structured Offer note';

  const client = (proposal?.company || prospect?.name || proposal?.clientName || '').trim();
  if (client) sources.client = proposal ? 'linked proposal' : 'prospect record';

  const prospectKey = proposal?.prospectKey ?? (prospect ? `prospect:${prospect.id}` : '');
  if (prospectKey) sources.prospectKey = 'linked prospect';

  const priceCents = proposal?.priceCents ?? v52LockedPriceCents(sprint, false);
  if (proposal?.priceCents) sources.priceCents = 'linked proposal';
  else if (priceCents !== null) sources.priceCents = 'v5.4 locked price';
  else unknowns.push('price (unconfirmed)');

  const pick = (k: string, pv: string | null | undefined, pr: string | null | undefined): string => {
    const a = (pv ?? '').trim();
    const b = (pr ?? '').trim();
    if (a) { sources[k] = 'linked proposal'; return a; }
    if (b) { sources[k] = 'prospect record'; return b; }
    return '';
  };

  const values: JobAutofill = {
    client,
    prospectKey,
    sprint,
    priceCents,
    startDate: today,
    test: prospect?.test === true,
    country: pick('country', proposal?.country, prospect?.country),
    timezone: pick('timezone', proposal?.timezone, prospect?.timezone),
    currency: ((proposal?.currency ?? prospect?.currency) as Currency) ?? 'USD',
    language: pick('language', proposal?.language, prospect?.language),
    phoneCode: pick('phoneCode', proposal?.phoneCode, prospect?.phoneCode),
    addressCountry: pick('addressCountry', proposal?.addressCountry, prospect?.addressCountry),
    asyncNote: pick('asyncNote', proposal?.asyncNote, prospect?.asyncNote),
  };

  const label = proposal && prospect ? 'proposal & prospect' : proposal ? 'linked proposal' : 'prospect record';
  return {
    values,
    sources,
    unknowns,
    summary: prospect || proposal ? summaryOf(label, Object.keys(sources).length, unknowns) : null,
  };
}

// ---------- 4. Invoice (re-exported from ./autofill-invoice.ts) ----------

// ---------- 5. Message ----------
export interface MessageAutofill {
  recipient: string;
  body: string;
  channel: string | null;
  followupHint: string | null;
  usedSavedScript: boolean;
}

function detectChannel(text: string): string | null {
  const s = text.toLowerCase();
  for (const ch of SEND_CHANNELS) {
    if (s.includes(ch.toLowerCase())) return ch;
  }
  return null;
}

export function autofillMessage(opts: {
  key: string;
  prospect?: Prospect | null;
  job?: JobFull['job'] | null;
  comm?: Communication | null;
  noteText?: string | null;
  templateId?: TemplateId | string;
}): AutofillResult<MessageAutofill> {
  const { key, prospect, job, comm, noteText, templateId = 'follow-up' } = opts;
  const n = parseProspectNote(noteText);
  const sources: Record<string, string> = {};
  const unknowns: string[] = [];

  const recipient = (prospect?.name || job?.client || comm?.who || comm?.title || '').trim();
  if (recipient) sources.recipient = prospect ? 'prospect record' : job ? 'job record' : 'message record';

  const savedScript = n.script.trim();
  let body = '';
  let usedSavedScript = false;
  if (savedScript) {
    body = savedScript;
    usedSavedScript = true;
    sources.body = 'Exact send script note';
  } else {
    const project = job ? `${SPRINT_LABEL[job.sprint] ?? job.sprint} for ${job.client}` : prospect?.name || '';
    body = renderTemplate(templateId, { name: prospect?.contact ?? undefined, project: project || undefined });
    sources.body = 'template & verified record';
  }

  const channel = comm?.channel || detectChannel(`${n.context}\n${n.followup}`) || null;
  if (channel) sources.channel = comm?.channel ? 'message record' : 'structured notes';

  const followupHint = n.followup.trim() || prospect?.nextStep || null;
  if (!prospect?.contact && !comm && key.startsWith('prospect:')) unknowns.push('contact name');

  const summary = usedSavedScript
    ? 'Auto-filled from Exact send script (edit optional)'
    : recipient
      ? summaryOf('template & linked record', Object.keys(sources).length, unknowns)
      : null;

  return {
    values: { recipient, body, channel, followupHint, usedSavedScript },
    sources,
    unknowns,
    summary,
  };
}

// ---------- 6. Structured Prospect Notes ----------
export function autofillNotes(
  prospect: Prospect | null | undefined,
  existingNoteText?: string | null,
): AutofillResult<Partial<StructuredProspectNote>> {
  const parsed = parseProspectNote(existingNoteText);
  const suggestions: Partial<StructuredProspectNote> = {};
  const sources: Record<string, string> = {};
  const unknowns: string[] = [];

  if (!prospect) return { values: suggestions, sources, unknowns, summary: null };

  // Never overwrite existing saved sections; suggest only verified fields for empty Context / Follow-up.
  if (!parsed.context.trim()) {
    const bits = [
      prospect.name ? `Business: ${prospect.name}` : '',
      prospect.area ? `Area: ${prospect.area}` : '',
      prospect.contact ? `Contact: ${prospect.contact}` : '',
      prospect.website ? `Website: ${prospect.website}` : '',
      prospect.country && prospect.country !== 'United States' ? `Country: ${prospect.country}` : '',
      prospect.source ? `Source: ${prospect.source}` : '',
    ].filter(Boolean);
    if (bits.length) {
      suggestions.context = bits.join('\n');
      sources.context = 'prospect record';
    }
  }
  if (!parsed.followup.trim()) {
    const bits = [
      prospect.nextStep ? `Next step: ${prospect.nextStep}` : '',
      prospect.nextStepDue ? `Due: ${prospect.nextStepDue}` : '',
    ].filter(Boolean);
    if (bits.length) {
      suggestions.followup = bits.join('\n');
      sources.followup = 'prospect record';
    }
  }

  if (!parsed.evidence.trim()) unknowns.push('evidence');
  if (!parsed.offer.trim()) unknowns.push('offer');
  if (!parsed.script.trim()) unknowns.push('exact send script');

  const filled = Object.keys(sources).length;
  return {
    values: suggestions,
    sources,
    unknowns,
    summary: filled ? summaryOf('prospect record', filled, unknowns) : null,
  };
}

// ---------- 7. Handoff ----------
export interface HandoffAutofill {
  summary: string;
  nextSteps: string;
}

export function autofillHandoff(
  full: JobFull,
  noteText?: string | null,
): AutofillResult<HandoffAutofill> {
  const { job, tasks, deliverables, invoices } = full;
  const n = parseProspectNote(noteText);
  const sources: Record<string, string> = { summary: 'job record', nextSteps: 'v5.4 support and care terms' };
  const unknowns: string[] = [];

  const sprintName = SPRINT_LABEL[job.sprint] ?? job.sprint;
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const openCount = tasks.length - doneCount;
  const approvedCount = deliverables.filter((d) => d.status === 'Approved' || d.status === 'Delivered').length;
  const finalInv = invoices.find((i) => i.kind === 'final');

  const summaryParts = [
    `Handoff for ${job.client}: ${sprintName} (${doneCount}/${tasks.length} checklist tasks completed${openCount ? `; ${openCount} open` : ''}).`,
    `${approvedCount} approved ${approvedCount === 1 ? 'deliverable' : 'deliverables'} included.`,
    finalInv ? `Final invoice: ${finalInv.number} (${finalInv.status}).` : '',
  ].filter(Boolean);

  if (!finalInv) unknowns.push('final invoice');

  const nextParts = [
    'Review the deliverables below and reply with any questions.',
    'If anything delivered looks broken, tell me within 14 days of handoff and I will fix it.',
    'Your site, domain, source files, and accounts are yours; Launch hosting is client-owned, DNS is web records only with MX/TXT untouched, and source transfers on final payment.',
    'After 14 days: self-managed $0/month ($75/small change) or $99/month Care Plan via automatic Stripe Subscription, cancel with at least 7 days notice.',
    n.success.trim() ? `Success check: ${n.success.trim()}` : '',
  ].filter(Boolean);
  if (n.success.trim()) sources.nextSteps = 'v5.4 support and care terms + Success check note';

  return {
    values: { summary: summaryParts.join(' '), nextSteps: nextParts.join(' ') },
    sources,
    unknowns,
    summary: summaryOf('job record', Object.keys(sources).length, unknowns),
  };
}
