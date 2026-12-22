// 3.1 preview: Serrano Signal agreements. Pure model shared by the page, the Worker
// and the tests (scripts/test-agreement.mjs). An agreement is the short written
// agreement the v5.4 proposal promises before work starts, generated from an
// approved/sent proposal's sprint and price. It records where that agreement stands
// (draft -> sent -> accepted, or void); it never forges a signature. "Accepted" is
// only ever recorded by Marco, with the date and the method he actually received it
// by (signed PDF, e-sign service, email confirmation, ...). Nothing here sends
// anything, and no agent route touches agreements.
import {
  SPRINTS, formatProposalPrice, paymentSplit, validDay,
  type ProposalDraft, type Result, type SprintId,
} from './proposal.ts';

export type { Result };

/** Proposal sprints plus Marketing Strategy (internal/unconfirmed workflow template), so terms can be generated for either. */
export const AGREEMENT_SPRINTS = ['discovery', 'design', 'launch', 'marketing'] as const;
export type AgreementSprint = (typeof AGREEMENT_SPRINTS)[number];
export const AGREEMENT_SPRINT_NAMES: Record<AgreementSprint, string> = {
  discovery: 'Discovery Sprint', design: 'Design Sprint',
  launch: 'Launch Sprint', marketing: 'Marketing Strategy (internal, unconfirmed)',
};
export const isAgreementSprint = (v: unknown): v is AgreementSprint =>
  typeof v === 'string' && (AGREEMENT_SPRINTS as readonly string[]).includes(v);

export const AGREEMENT_STATUSES = ['draft', 'sent', 'accepted', 'void'] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

/** draft -> sent -> accepted; a draft or sent agreement can be voided. Accepted and
 *  void are final: what the client agreed to stays on record. */
export const AGREEMENT_TRANSITIONS: Record<AgreementStatus, readonly AgreementStatus[]> = {
  draft: ['sent', 'void'],
  sent: ['accepted', 'void'],
  accepted: [],
  void: [],
};
export const canTransitionAgreement = (from: AgreementStatus, to: AgreementStatus): boolean =>
  (AGREEMENT_TRANSITIONS[from] ?? []).includes(to);

export interface AgreementTerms {
  scope: string;
  timeline: string;
  revision: string;
  payment: string;
  ip: string;
  support: string;
}

export interface Agreement {
  id: number;
  proposalId: number;
  prospectKey: string;
  client: string;
  sprint: AgreementSprint;
  priceCents: number;
  status: AgreementStatus;
  terms: AgreementTerms;
  /** Epoch ms Marco marked it sent, or null. Recording only; nothing is auto-sent. */
  sentAt: number | null;
  /** YYYY-MM-DD the client accepted, as recorded by Marco, or null. */
  acceptedDate: string | null;
  /** How acceptance arrived (e.g. "signed PDF returned by email"), or null. */
  acceptedMethod: string | null;
  createdAt: number;
  updatedAt: number;
}

const MARKETING_SCOPE = [
  'Audience and persona research',
  'Competitor audit (positioning, channels, content)',
  'Channel strategy: where to show up and why',
  'Content pillars and calendar',
  'SEO basics: keywords, on-page, citations and local SEO',
  'Paid and social campaign plan',
  'GA4 measurement plan (events, conversions, UTMs)',
  'KPI dashboard and reporting cadence',
  'Optimization sprint: A/B tests and next experiments',
];
const MARKETING_TIMELINE = '14 to 21 calendar days';

/** The sprint's standard price when the caller does not name one. */
export function agreementPriceCents(sprint: AgreementSprint): number {
  if (!isAgreementSprint(sprint)) throw new Error(`unknown sprint: ${sprint}`);
  if (sprint === 'marketing') {
    throw new Error('Marketing Strategy is internal/unconfirmed and requires a Marco-entered priceCents');
  }
  return SPRINTS[sprint as SprintId].priceCents;
}

/**
 * The six term blocks for a sprint at a price, mirroring the v5.4 proposal terms:
 * fixed scope, typical timeline with exact dates confirmed after kickoff, one
 * consolidated revision round, 50/50 through Stripe Invoicing due in 7 days,
 * ownership on final payment, 14-day bug-fix support. The price is the proposal's
 * price (founding Discovery included), never recomputed upward.
 */
export function agreementTerms(sprint: AgreementSprint, priceCents: number = agreementPriceCents(sprint)): AgreementTerms {
  if (!isAgreementSprint(sprint)) throw new Error(`unknown sprint: ${sprint}`);
  if (!Number.isInteger(priceCents) || priceCents <= 0) {
    throw new Error(`priceCents must be a positive whole number of cents: ${priceCents}`);
  }
  const name = AGREEMENT_SPRINT_NAMES[sprint];
  const split = paymentSplit(priceCents);
  const scope = sprint === 'marketing'
    ? `${name}: an internal, unconfirmed digital marketing strategy workflow template (custom price set by Marco). Included: ${MARKETING_SCOPE.join('; ')}. `
      + 'Not included: paid ad spend or ad budget management, daily community management, ongoing content production or posting, '
      + 'and custom software engineering. Out-of-scope additions are quoted in writing before work begins.'
    : `${name}: ${SPRINTS[sprint].summary} Included: ${SPRINTS[sprint].included.join(' ')} `
      + `Not included: ${SPRINTS[sprint].notIncluded} Out-of-scope additions are quoted in writing before work begins.`;
  const timelineText = sprint === 'marketing' ? MARKETING_TIMELINE : SPRINTS[sprint].timeline;
  return {
    scope: `${scope} Marco leads every decision directly (human-led, AI-assisted); before work starts the client gets a short written note on how AI tools and project information are used, for their OK.`,
    timeline: `The ${name} typically runs ${timelineText}. Exact start and delivery dates are confirmed in writing after the kickoff call, based on the agreed scope and the open sprint slot. Day 1 starts once this agreement is accepted, the first payment clears, and the needed access is in place. Consolidated feedback within 48 hours of each milestone keeps the work moving; longer feedback shifts the timeline by the same amount, and feedback delayed by more than 7 calendar days pauses the sprint until the next open slot.`,
    revision: 'One consolidated revision round is included: one grouped set of feedback from one designated decision-maker, and Marco makes those changes. Extra revision rounds, or changes after a milestone is approved, are quoted in writing before they begin.',
    payment: `${name} total: ${formatProposalPrice(priceCents)}, fixed price with no hourly billing. 50% (${formatProposalPrice(split.upfrontCents)}) upfront to reserve the sprint slot and 50% (${formatProposalPrice(split.deliveryCents)}) on delivery, sent and paid through Stripe Invoicing, due within 7 days. There is no money-back guarantee; ending early in writing means paying for work done and keeping everything delivered and paid for. Staging previews during Discovery and Design are hosted free on the Serrano Signal preview environment. At Launch, production hosting is client-owned with zero markup, the domain is bought direct from the registrar with no markup, and other third-party services are paid directly by the client. For Launch, the final 50% is due on the live staging build and handoff package and is not delayed by domain access.`,
    ip: 'Once the final payment is made, everything created specifically for this project belongs to the client, including source repository / project files at Launch with secrets removed and a handoff document. The client owns the site, domain, hosting account, analytics account, and form submissions. Domain DNS uses delegate access, web records only (A/CNAME), with email records (MX/TXT) untouched and no shared passwords. Serrano Signal keeps the general templates, methods and know-how it brings to every project. The project is only shown in a portfolio or case study with the client\'s written permission first. Client business information stays private; an NDA is available on request.',
    support: 'Marco Serrano runs kickoff, walkthrough, and close calls; milestone updates use a recorded screen walkthrough checked for smooth playback. If a broken link, prototype interaction issue or tracking error in what was delivered shows up within 14 days of handoff, Marco fixes it. After that window: self-managed $0/month to Serrano Signal with small changes at $75 per small change, or the $99/month Care Plan billed automatically via Stripe Subscription (managed hosting oversight, SSL/uptime checks, up to 2 small updates per month with no rollover, monthly snapshot, bug fixes while subscribed, agent profile updates inside monthly updates), cancel with at least 7 days notice before the next billing cycle. New work or scope changes after handoff are quoted separately in writing before they begin.',
  };
}

/** A new draft agreement (no id yet) generated from an approved/sent proposal. */
export function agreementFromProposal(
  proposal: Pick<ProposalDraft, 'id' | 'prospectKey' | 'clientName' | 'company' | 'sprint' | 'priceCents'>,
  now: number,
): Omit<Agreement, 'id'> {
  if (proposal.id === null) throw new Error('an agreement needs a saved proposal');
  return {
    proposalId: proposal.id,
    prospectKey: proposal.prospectKey,
    client: proposal.company ?? proposal.clientName,
    sprint: proposal.sprint,
    priceCents: proposal.priceCents,
    status: 'draft',
    terms: agreementTerms(proposal.sprint, proposal.priceCents),
    sentAt: null,
    acceptedDate: null,
    acceptedMethod: null,
    createdAt: now,
    updatedAt: now,
  };
}

// ---------- input validation ----------

const err = (error: string): Result<never> => ({ ok: false, error });
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

function noUnknown(r: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const k of Object.keys(r)) if (!allowed.includes(k)) return `unknown field: ${k}`;
  return null;
}

const cleanLine = (raw: string): string =>
  raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/\s+/g, ' ').trim();

export interface AgreementCreateInput { proposalId: number }

/** Validate a create body { proposalId }. The store checks the proposal's status. */
export function parseAgreementInput(raw: unknown): Result<AgreementCreateInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['proposalId']);
  if (unknown) return err(unknown);
  const id = raw.proposalId;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > Number.MAX_SAFE_INTEGER) {
    return err('proposalId must be a positive whole number');
  }
  return { ok: true, value: { proposalId: id } };
}

export interface AgreementStatusInput {
  status: AgreementStatus;
  /** Required (real YYYY-MM-DD) when status is accepted; null otherwise. */
  acceptedDate: string | null;
  /** Required when status is accepted; null otherwise. */
  method: string | null;
}

/**
 * Validate a status body { status, acceptedDate?, method? }. Accepted is Marco
 * recording a real acceptance, so it needs both the date and how it arrived;
 * there is no signature to forge here. Date/method on any other status is refused
 * rather than silently dropped.
 */
export function parseAgreementStatusInput(raw: unknown): Result<AgreementStatusInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['status', 'acceptedDate', 'method']);
  if (unknown) return err(unknown);
  if (typeof raw.status !== 'string' || !(AGREEMENT_STATUSES as readonly string[]).includes(raw.status)) {
    return err(`status must be one of ${AGREEMENT_STATUSES.join(', ')}`);
  }
  const status = raw.status as AgreementStatus;
  const hasDate = raw.acceptedDate !== undefined && raw.acceptedDate !== null && raw.acceptedDate !== '';
  const hasMethod = raw.method !== undefined && raw.method !== null && raw.method !== '';
  if (status !== 'accepted') {
    if (hasDate || hasMethod) return err('acceptedDate and method only come with status accepted');
    return { ok: true, value: { status, acceptedDate: null, method: null } };
  }
  if (!hasDate || !validDay(raw.acceptedDate)) {
    return err('acceptedDate is required when recording acceptance and must be a real day, YYYY-MM-DD');
  }
  if (!hasMethod || typeof raw.method !== 'string') {
    return err('method is required when recording acceptance (how the client accepted, e.g. signed PDF returned by email)');
  }
  if (raw.method.length > 240) return err('method must be at most 120 characters');
  const method = cleanLine(raw.method);
  if (!method) return err('method is required when recording acceptance (how the client accepted, e.g. signed PDF returned by email)');
  if (method.length > 120) return err('method must be at most 120 characters');
  if (/\[(?:[A-Z][A-Z0-9 _/-]{1,60}|TODO|TBD|PLACEHOLDER|INSERT[^\]\n]*)\]/.test(method)) {
    return err('method still contains a bracket placeholder; write the real text');
  }
  return { ok: true, value: { status, acceptedDate: raw.acceptedDate, method } };
}
