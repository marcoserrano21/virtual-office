// 3.0.2: the proposal_draft table's SQL, kept pure like invoice-store/manual-store so
// node can run the same statements against node:sqlite (scripts/test-proposal.mjs) that
// the Durable Object runs. Additive table only: a sync never touches it and older code
// ignores it. The full validated input is kept as JSON in fields, with prospect_key,
// sprint, price_cents and status broken out for listing; the price is always recomputed
// from the model on create, never trusted from the caller. A draft must be approved
// before it can be sent (the model's transition table), and a sent draft cannot be
// deleted: what went out stays on record.
import {
  canTransitionProposal, proposalPriceCents, proposalSig, proposalValidUntil,
  type ProposalDraft, type ProposalInput, type ProposalStatus,
} from '../src/proposal';
import type { Q } from './tap-store';

export function ensureProposalSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS proposal_draft (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prospect_key TEXT NOT NULL,
    fields TEXT NOT NULL,
    sprint TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    client_id TEXT
  )`);
  q(`CREATE UNIQUE INDEX IF NOT EXISTS proposal_draft_client ON proposal_draft (client_id) WHERE client_id IS NOT NULL`);
  q(`CREATE INDEX IF NOT EXISTS proposal_draft_prospect ON proposal_draft (prospect_key, created_at DESC, id DESC)`);
}

const COLS = `id, prospect_key, fields, sprint, price_cents, status, created_at, updated_at, client_id`;

type Row = {
  id: number; prospect_key: string; fields: string; sprint: string; price_cents: number;
  status: string; created_at: number; updated_at: number; client_id: string | null;
};

function toDraft(r: Row): ProposalDraft {
  const input = JSON.parse(r.fields) as ProposalInput;
  return {
    ...input,
    id: Number(r.id),
    status: r.status as ProposalStatus,
    priceCents: Number(r.price_cents),
    validUntil: proposalValidUntil(input.date),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

export function getProposalDraft(q: Q, id: number): ProposalDraft | null {
  const r = (q(`SELECT ${COLS} FROM proposal_draft WHERE id = ?`, id) as unknown as Row[])[0];
  return r ? toDraft(r) : null;
}

/** Every draft, newest first. */
export const listAllProposals = (q: Q): ProposalDraft[] =>
  (q(`SELECT ${COLS} FROM proposal_draft ORDER BY created_at DESC, id DESC`) as unknown as Row[]).map(toDraft);

/** One prospect's drafts, newest first. */
export const listProposalsByProspect = (q: Q, prospectKey: string): ProposalDraft[] =>
  (q(`SELECT ${COLS} FROM proposal_draft WHERE prospect_key = ? ORDER BY created_at DESC, id DESC`, prospectKey) as unknown as Row[]).map(toDraft);

export type CreateProposalResult =
  | { draft: ProposalDraft; duplicate?: boolean }
  | { conflict: true };

/**
 * Save a validated input as a draft. A repeated clientId with the same input returns
 * the first draft (duplicate); with different input it is a conflict. The Durable
 * Object runs one call's writes atomically, so the row lands whole.
 */
export function createProposalDraft(q: Q, input: ProposalInput, now: number): CreateProposalResult {
  if (input.clientId) {
    const prev = (q(`SELECT ${COLS} FROM proposal_draft WHERE client_id = ?`, input.clientId) as unknown as Row[])[0];
    if (prev) {
      const prevInput = JSON.parse(prev.fields) as ProposalInput;
      return proposalSig(prevInput) === proposalSig(input)
        ? { draft: toDraft(prev), duplicate: true }
        : { conflict: true };
    }
  }
  const priceCents = proposalPriceCents(input.sprint, input.founding);
  const id = Number(q(
    `INSERT INTO proposal_draft (prospect_key, fields, sprint, price_cents, status, created_at, updated_at, client_id)
     VALUES (?, ?, ?, ?, 'draft', ?, ?, ?) RETURNING id`,
    input.prospectKey, JSON.stringify(input), input.sprint, priceCents, now, now, input.clientId,
  )[0].id);
  return { draft: getProposalDraft(q, id)! };
}

export type ProposalStatusResult =
  | { draft: ProposalDraft }
  | { missing: true }
  | { error: string };

/** Move a draft along draft -> approved -> sent (approved may go back to draft). */
export function setProposalStatus(q: Q, id: number, status: ProposalStatus, now: number): ProposalStatusResult {
  const before = getProposalDraft(q, id);
  if (!before) return { missing: true };
  if (!canTransitionProposal(before.status, status)) {
    return { error: `a ${before.status} proposal cannot become ${status}` };
  }
  q(`UPDATE proposal_draft SET status = ?, updated_at = ? WHERE id = ?`, status, now, id);
  return { draft: getProposalDraft(q, id)! };
}

export type DeleteProposalResult =
  | { deleted: true }
  | { missing: true }
  | { error: string };

/** Delete a draft, changes-requested or approved proposal and any agreements linked to it. A sent one stays on record (except on prospect cascade delete). */
export function deleteProposalDraft(q: Q, id: number): DeleteProposalResult {
  const before = getProposalDraft(q, id);
  if (!before) return { missing: true };
  if (before.status === 'sent') return { error: 'a sent proposal cannot be deleted' };
  const hasTable = (name: string) => q(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`, name).length > 0;
  if (hasTable('agreement')) q(`DELETE FROM agreement WHERE proposal_id = ?`, id);
  if (hasTable('job')) q(`UPDATE job SET proposal_id = NULL WHERE proposal_id = ?`, id);
  q(`DELETE FROM proposal_draft WHERE id = ?`, id);
  return { deleted: true };
}
