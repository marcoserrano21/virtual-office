// 3.1 preview: the agreement table's SQL, kept pure like proposal-store/job-store so
// node can run the same statements against node:sqlite (scripts/test-agreement.mjs)
// that the Durable Object runs. Additive table only: a sync never touches it and
// older code ignores it. One live agreement per proposal: creating again returns
// the existing non-void agreement instead of a duplicate, and only a voided one
// frees the slot for a fresh draft. Acceptance is recorded by Marco with a date
// and method; nothing here signs, sends or approves anything.
import {
  agreementFromProposal, canTransitionAgreement,
  type Agreement, type AgreementStatus, type AgreementStatusInput, type AgreementTerms,
} from '../src/agreement';
import { ensureProposalSchema, getProposalDraft } from './proposal-store';
import type { Q } from './tap-store';

export function ensureAgreementSchema(q: Q): void {
  ensureProposalSchema(q);
  q(`CREATE TABLE IF NOT EXISTS agreement (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proposal_id INTEGER NOT NULL,
    prospect_key TEXT NOT NULL,
    client TEXT NOT NULL,
    sprint TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    status TEXT NOT NULL,
    terms TEXT NOT NULL,
    sent_at INTEGER,
    accepted_date TEXT,
    accepted_method TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS agreement_proposal ON agreement (proposal_id, created_at DESC, id DESC)`);
  q(`CREATE INDEX IF NOT EXISTS agreement_status ON agreement (status, created_at DESC, id DESC)`);
}

const COLS = `id, proposal_id, prospect_key, client, sprint, price_cents, status, terms,
  sent_at, accepted_date, accepted_method, created_at, updated_at`;

type Row = {
  id: number; proposal_id: number; prospect_key: string; client: string; sprint: string;
  price_cents: number; status: string; terms: string; sent_at: number | null;
  accepted_date: string | null; accepted_method: string | null;
  created_at: number; updated_at: number;
};

function toAgreement(r: Row): Agreement {
  let terms: AgreementTerms = { scope: '', timeline: '', revision: '', payment: '', ip: '', support: '' };
  try { terms = { ...terms, ...(JSON.parse(r.terms) as AgreementTerms) }; } catch { /* stored by us, so never */ }
  return {
    id: Number(r.id), proposalId: Number(r.proposal_id), prospectKey: r.prospect_key,
    client: r.client, sprint: r.sprint as Agreement['sprint'],
    priceCents: Number(r.price_cents), status: r.status as AgreementStatus, terms,
    sentAt: r.sent_at === null ? null : Number(r.sent_at),
    acceptedDate: r.accepted_date, acceptedMethod: r.accepted_method,
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  };
}

export function getAgreement(q: Q, id: number): Agreement | null {
  const r = (q(`SELECT ${COLS} FROM agreement WHERE id = ?`, id) as unknown as Row[])[0];
  return r ? toAgreement(r) : null;
}

/** Every agreement, newest first (the dashboard response's agreements list). */
export const listAgreements = (q: Q): Agreement[] =>
  (q(`SELECT ${COLS} FROM agreement ORDER BY created_at DESC, id DESC`) as unknown as Row[]).map(toAgreement);

/** The newest agreement for a proposal whatever its status (void included), or null. */
export function latestAgreementForProposal(q: Q, proposalId: number): Agreement | null {
  const r = (q(
    `SELECT ${COLS} FROM agreement WHERE proposal_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
    proposalId,
  ) as unknown as Row[])[0];
  return r ? toAgreement(r) : null;
}

/** The newest non-void agreement for a proposal, or null. This is the live one. */
export function activeAgreementForProposal(q: Q, proposalId: number): Agreement | null {
  const r = (q(
    `SELECT ${COLS} FROM agreement WHERE proposal_id = ? AND status != 'void'
     ORDER BY created_at DESC, id DESC LIMIT 1`,
    proposalId,
  ) as unknown as Row[])[0];
  return r ? toAgreement(r) : null;
}

/** The accepted agreement for a proposal, or null. The job gate reads this. */
export function acceptedAgreementForProposal(q: Q, proposalId: number): Agreement | null {
  const r = (q(
    `SELECT ${COLS} FROM agreement WHERE proposal_id = ? AND status = 'accepted'
     ORDER BY created_at DESC, id DESC LIMIT 1`,
    proposalId,
  ) as unknown as Row[])[0];
  return r ? toAgreement(r) : null;
}

export type CreateAgreementResult =
  | { agreement: Agreement; duplicate?: boolean }
  | { missing: true }
  | { error: string };

/**
 * Generate the draft agreement for a proposal. The proposal must exist and be
 * approved or sent (a draft proposal has nothing to agree to yet). Idempotent:
 * a proposal with a live (non-void) agreement gets that agreement back with
 * duplicate: true, so a retried click cannot fork the record.
 */
export function createAgreementForProposal(
  q: Q, proposalId: number, now: number,
): CreateAgreementResult {
  const proposal = getProposalDraft(q, proposalId);
  if (!proposal) return { missing: true };
  if (proposal.status !== 'approved' && proposal.status !== 'sent') {
    return { error: `proposal ${proposalId} is ${proposal.status}; an agreement needs an approved or sent proposal` };
  }
  const existing = activeAgreementForProposal(q, proposalId);
  if (existing) return { agreement: existing, duplicate: true };
  const draft = agreementFromProposal(proposal, now);
  const id = Number(q(
    `INSERT INTO agreement (proposal_id, prospect_key, client, sprint, price_cents, status,
       terms, sent_at, accepted_date, accepted_method, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, NULL, NULL, NULL, ?, ?) RETURNING id`,
    draft.proposalId, draft.prospectKey, draft.client, draft.sprint, draft.priceCents,
    JSON.stringify(draft.terms), now, now,
  )[0].id);
  return { agreement: getAgreement(q, id)! };
}

export type AgreementStatusResult =
  | { agreement: Agreement }
  | { missing: true }
  | { error: string };

/**
 * Move an agreement along draft -> sent -> accepted (draft/sent -> void). Sent
 * stamps sentAt; accepted records Marco's date + method, both required, checked
 * again here so no caller can record a bare acceptance.
 */
export function setAgreementStatus(
  q: Q, id: number, input: AgreementStatusInput, now: number,
): AgreementStatusResult {
  const before = getAgreement(q, id);
  if (!before) return { missing: true };
  if (!canTransitionAgreement(before.status, input.status)) {
    return { error: `a ${before.status} agreement cannot become ${input.status}` };
  }
  if (input.status === 'accepted' && (!input.acceptedDate || !input.method)) {
    return { error: 'recording acceptance needs the accepted date and the method it arrived by' };
  }
  q(
    `UPDATE agreement SET status = ?, sent_at = ?, accepted_date = ?, accepted_method = ?,
       updated_at = ? WHERE id = ?`,
    input.status,
    input.status === 'sent' ? now : before.sentAt,
    input.status === 'accepted' ? input.acceptedDate : before.acceptedDate,
    input.status === 'accepted' ? input.method : before.acceptedMethod,
    now, id,
  );
  return { agreement: getAgreement(q, id)! };
}
