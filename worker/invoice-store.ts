// 3.0.2: the invoice tables' SQL, kept pure like tap-store/manual-store so node can run the
// same statements against node:sqlite (scripts/test-invoicing.mjs) that the Durable Object
// runs. Additive tables only: invoice + invoice_audit. A sync never touches them, older code
// ignores them. Delete is a soft-delete tombstone (3.4.9): row, number, link and audit stay.
// Every change writes one invoice_audit row with actor Marco and the before/after invoice.
import {
  applyStatus, changedFields, etToday, filterReady, invoiceNumber, invoiceSig, invoicesToCsv, unifyReady,
  summarize, type Invoice, type InvoiceEditInput, type InvoiceInput, type InvoicingResponse,
  type DeletedInvoiceSummary, type PayMethod, type ReadyProject, type StatusInput,
} from '../src/invoicing-model';
import type { Q } from './tap-store';
import { currencyOr, timeZoneOr } from '../src/intl';

export const INVOICE_ACTOR = 'Marco';

export function ensureInvoiceSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS invoice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT NOT NULL UNIQUE,
    year INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    client TEXT NOT NULL,
    project_key TEXT,
    project_title TEXT,
    description TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    issued_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL,
    paid_date TEXT,
    pay_method TEXT,
    pay_ref TEXT,
    notes TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    client_id TEXT,
    input TEXT,
    UNIQUE (year, seq)
  )`);
  // 3.2 additive: optional https payment link Marco pastes. Older code ignores it.
  const invCols = (q(`PRAGMA table_info(invoice)`) as { name: string }[]).map((c) => c.name);
  if (!invCols.includes('payment_link')) q(`ALTER TABLE invoice ADD COLUMN payment_link TEXT`);
  // 3.3 additive: billed line items as JSON. Older code ignores them.
  if (!invCols.includes('line_items')) q(`ALTER TABLE invoice ADD COLUMN line_items TEXT`);
  for(const col of ['currency','country','timezone','language','phone_code','address_country','async_note','tax_note','payment_note']) if(!invCols.includes(col)) q(`ALTER TABLE invoice ADD COLUMN ${col} TEXT`);
  // 3.4.9 additive: soft-delete tombstone. Older code ignores it.
  if (!invCols.includes('deleted_at')) q(`ALTER TABLE invoice ADD COLUMN deleted_at INTEGER`);
  // Link table shared with job-store (same shape); created here too so the
  // invoicing payload can read job links whichever schema ran first.
  q(`CREATE TABLE IF NOT EXISTS job_invoice (
    job_id INTEGER NOT NULL, invoice_id INTEGER NOT NULL, kind TEXT NOT NULL,
    PRIMARY KEY (job_id, kind), UNIQUE (invoice_id))`);
  q(`CREATE UNIQUE INDEX IF NOT EXISTS invoice_client ON invoice (client_id) WHERE client_id IS NOT NULL`);
  q(`CREATE INDEX IF NOT EXISTS invoice_project ON invoice (project_key) WHERE project_key IS NOT NULL`);
  q(`CREATE TABLE IF NOT EXISTS invoice_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    actor TEXT NOT NULL,
    at INTEGER NOT NULL,
    detail TEXT NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS invoice_audit_invoice ON invoice_audit (invoice_id, id)`);
}

const BASE_COLS = `invoice.id, number, client, project_key, project_title, description, amount_cents,
  issued_date, due_date, status, paid_date, pay_method, pay_ref, payment_link, line_items, notes, currency, country, timezone, language, phone_code, address_country, async_note, tax_note, payment_note,
  invoice.created_at, invoice.updated_at, invoice.deleted_at,
  (SELECT job_id FROM job_invoice WHERE invoice_id = invoice.id) AS job_id,
  (SELECT kind FROM job_invoice WHERE invoice_id = invoice.id) AS job_kind`;

function colsFor(q: Q): string {
  const hasJob = q(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'job'`).length > 0;
  const hasTest = hasJob && (q(`PRAGMA table_info(job)`) as { name: string }[]).some((c) => c.name === 'test');
  return `${BASE_COLS}, ${hasTest ? '(SELECT test FROM job WHERE id = (SELECT job_id FROM job_invoice WHERE invoice_id = invoice.id))' : '0'} AS job_test`;
}

type Row = {
  id: number; number: string; client: string; project_key: string | null; project_title: string | null;
  description: string; amount_cents: number; issued_date: string; due_date: string; status: string;
  paid_date: string | null; pay_method: string | null; pay_ref: string | null; payment_link: string | null; line_items: string | null; notes: string | null;
  created_at: number; updated_at: number; deleted_at: number | null; job_id: number | null; job_kind: string | null; job_test: number | null; currency:string|null; country:string|null; timezone:string|null; language:string|null; phone_code:string|null; address_country:string|null; async_note:string|null; tax_note:string|null; payment_note:string|null;
};
const parseLines = (raw: string | null) => {
  try { const v = JSON.parse(raw ?? ''); return Array.isArray(v) && v.length ? v : null; } catch { return null; }
};

const toInvoice = (r: Row): Invoice => ({
  id: Number(r.id), number: r.number, client: r.client, projectKey: r.project_key,
  projectTitle: r.project_title, description: r.description, amountCents: Number(r.amount_cents),
  issuedDate: r.issued_date, dueDate: r.due_date, status: r.status as Invoice['status'],
  paidDate: r.paid_date, payMethod: r.pay_method as PayMethod | null, payRef: r.pay_ref, paymentLink: r.payment_link ?? null,
  lineItems: parseLines(r.line_items), jobId: r.job_id === null || r.job_id === undefined ? null : Number(r.job_id),
  jobKind: r.job_kind === 'deposit' || r.job_kind === 'final' ? r.job_kind : null,
  test: Number(r.job_test) === 1,
  notes: r.notes, currency:currencyOr(r.currency), country:r.country??'United States', timezone:timeZoneOr(r.timezone), language:r.language??'en', phoneCode:r.phone_code??'+1', addressCountry:r.address_country??r.country??'United States', asyncNote:r.async_note??null, taxNote:r.tax_note??null, paymentNote:r.payment_note??null, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), deletedAt: r.deleted_at === null || r.deleted_at === undefined ? null : Number(r.deleted_at),
});

/** Every invoice, newest first (the page re-sorts; the CSV re-sorts oldest first). */
export const readInvoices = (q: Q): Invoice[] =>
  (q(`SELECT ${colsFor(q)} FROM invoice WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC`) as Row[]).map(toInvoice);

/** Tombstones for the audit count/list. Never in lists, totals, calendar or CSV. */
export function readDeletedInvoices(q: Q): DeletedInvoiceSummary[] {
  return readAllInvoices(q).filter((i) => i.deletedAt).map((i) => ({
    id: i.id, number: i.number, client: i.client, amountCents: i.amountCents,
    currency: currencyOr(i.currency), status: i.status, test: i.test === true,
    jobId: i.jobId, deletedAt: i.deletedAt!,
  })).sort((a, b) => b.deletedAt - a.deletedAt || b.id - a.id);
}
export const readAllInvoices = (q: Q): Invoice[] =>
  (q(`SELECT ${colsFor(q)} FROM invoice ORDER BY created_at DESC, id DESC`) as Row[]).map(toInvoice);

export function invoiceById(q: Q, id: number): Invoice | null {
  const r = (q(`SELECT ${colsFor(q)} FROM invoice WHERE id = ?`, id) as Row[])[0];
  return r ? toInvoice(r) : null;
}

export interface InvoiceAuditEntry {
  id: number;
  invoiceId: number;
  action: 'created' | 'updated' | 'status' | 'deleted';
  actor: string;
  at: number;
  /** Parsed detail: { after } on create, { changed, before, after } on edit, { from, to, before, after } on status. */
  detail: Record<string, unknown>;
}

/** The audit trail, oldest first. Not served by the API; it is the office's own record. */
export function readInvoiceAudit(q: Q, invoiceId?: number): InvoiceAuditEntry[] {
  const rows = (invoiceId === undefined
    ? q(`SELECT id, invoice_id, action, actor, at, detail FROM invoice_audit ORDER BY id`)
    : q(`SELECT id, invoice_id, action, actor, at, detail FROM invoice_audit WHERE invoice_id = ? ORDER BY id`, invoiceId)
  ) as { id: number; invoice_id: number; action: string; actor: string; at: number; detail: string }[];
  return rows.map((r) => {
    let detail: Record<string, unknown> = {};
    try { detail = JSON.parse(r.detail) as Record<string, unknown>; } catch { /* stored by us, so never */ }
    return {
      id: Number(r.id), invoiceId: Number(r.invoice_id),
      action: r.action as InvoiceAuditEntry['action'], actor: r.actor, at: Number(r.at), detail,
    };
  });
}

function audit(q: Q, invoiceId: number, action: InvoiceAuditEntry['action'], now: number, detail: Record<string, unknown>): void {
  q(`INSERT INTO invoice_audit (invoice_id, action, actor, at, detail) VALUES (?, ?, ?, ?, ?)`,
    invoiceId, action, INVOICE_ACTOR, now, JSON.stringify(detail));
}

export type CreateResult =
  | { invoice: Invoice; duplicate?: boolean }
  | { conflict: true };

/**
 * Create an invoice with the next number for its issued year (INV-YYYY-####). Voided
 * numbers count, so a number is never reused. A repeated clientId with the same input
 * returns the first invoice (duplicate); with different input it is a conflict.
 * The Durable Object runs one call's writes atomically, so number + row + audit land together.
 */
export function createInvoice(q: Q, input: InvoiceInput, now: number): CreateResult {
  if (input.clientId) {
    const prev = (q(`SELECT ${colsFor(q)}, input FROM invoice WHERE client_id = ?`, input.clientId) as (Row & { input: string })[])[0];
    if (prev) return prev.deleted_at ? { conflict: true } : prev.input === invoiceSig(input) ? { invoice: toInvoice(prev), duplicate: true } : { conflict: true };
  }
  const year = Number(input.issuedDate.slice(0, 4));
  const seq = Number(q(`SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM invoice WHERE year = ?`, year)[0].next);
  const number = invoiceNumber(year, seq);
  const id = Number(q(
    `INSERT INTO invoice (number, year, seq, client, project_key, project_title, description,
       amount_cents, issued_date, due_date, status, paid_date, pay_method, pay_ref, payment_link, line_items, notes, currency, country, timezone, language, phone_code, address_country, async_note, tax_note, payment_note,
       created_at, updated_at, client_id, input)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    number, year, seq, input.client, input.projectKey, input.projectTitle, input.description,
    input.amountCents, input.issuedDate, input.dueDate, input.status, input.paymentLink,
    input.lineItems ? JSON.stringify(input.lineItems) : null, input.notes, input.currency??'USD', input.country??'United States', input.timezone??'America/New_York', input.language??'en', input.phoneCode??'+1', input.addressCountry??'United States', input.asyncNote??null, input.taxNote??null, input.paymentNote??null,
    now, now, input.clientId, invoiceSig(input),
  )[0].id);
  const invoice = invoiceById(q, id)!;
  audit(q, id, 'created', now, { after: invoice });
  return { invoice };
}

export type UpdateResult =
  | { invoice: Invoice; unchanged?: boolean }
  | { missing: true }
  | { locked: Invoice['status'] };

/** Edit editable fields. Void and sample invoices edit; real paid locks. No-op writes nothing. */
export function updateInvoice(q: Q, id: number, edit: InvoiceEditInput, now: number): UpdateResult {
  const before = invoiceById(q, id);
  if (!before || before.deletedAt) return { missing: true };
  if (before.status === 'paid' && !before.test) return { locked: before.status };
  const changed = changedFields(before, edit);
  if (!changed.length) return { invoice: before, unchanged: true };
  q(`UPDATE invoice SET client = ?, project_key = ?, project_title = ?, description = ?,
       amount_cents = ?, issued_date = ?, due_date = ?, payment_link = ?, line_items = ?, notes = ?, currency=?, country=?, timezone=?, language=?, phone_code=?, address_country=?, async_note=?, tax_note=?, payment_note=?, updated_at = ?
     WHERE id = ?`,
    edit.client, edit.projectKey, edit.projectTitle, edit.description, edit.amountCents,
    edit.issuedDate, edit.dueDate, edit.paymentLink, edit.lineItems ? JSON.stringify(edit.lineItems) : null, edit.notes, edit.currency??'USD', edit.country??'United States', edit.timezone??'America/New_York', edit.language??'en', edit.phoneCode??'+1', edit.addressCountry??'United States', edit.asyncNote??null, edit.taxNote??null, edit.paymentNote??null, now, id);
  const invoice = invoiceById(q, id)!;
  audit(q, id, 'updated', now, { changed, before, after: invoice });
  return { invoice };
}

export type StatusResult =
  | { invoice: Invoice }
  | { missing: true }
  | { error: string };

/** Move an invoice along draft -> sent -> paid (or to void). Legality is the model's call. */
export function changeInvoiceStatus(q: Q, id: number, input: StatusInput, now: number): StatusResult {
  const before = invoiceById(q, id);
  if (!before || before.deletedAt) return { missing: true };
  const applied = applyStatus(before, input, etToday(now));
  if (!applied.ok) return { error: applied.error };
  const next = applied.value;
  q(`UPDATE invoice SET status = ?, issued_date = ?, paid_date = ?, pay_method = ?, pay_ref = ?,
       updated_at = ? WHERE id = ?`,
    next.status, next.issuedDate, next.paidDate, next.payMethod, next.payRef, now, id);
  const invoice = invoiceById(q, id)!;
  audit(q, id, 'status', now, { from: before.status, to: next.status, before, after: invoice });
  return { invoice };
}

export type DeleteResult =
  | { invoice: Invoice; deleted: true; alreadyDeleted?: boolean }
  | { missing: true }
  | { error: string };

/**
 * Soft-delete: stamp deleted_at, keep row/number/job link, append audit with the exact
 * before snapshot. Sequence MAX(seq) still sees the row, so the number is never reused.
 * Confirm number must match exactly; a second delete is idempotent, no second audit row.
 */
export function deleteInvoice(q: Q, id: number, confirmNumber: string, now: number): DeleteResult {
  const before = invoiceById(q, id);
  if (!before) return { missing: true };
  if (before.number !== confirmNumber) return { error: `confirmNumber must match ${before.number} exactly` };
  if (before.deletedAt) return { invoice: before, deleted: true, alreadyDeleted: true };
  q(`UPDATE invoice SET deleted_at = ?, updated_at = ? WHERE id = ?`, now, now, id);
  const invoice = invoiceById(q, id)!;
  audit(q, id, 'deleted', now, { before, after: invoice, numberRetained: before.number });
  return { invoice, deleted: true };
}

/**
 * The GET /api/invoicing payload. `ready` is the completed projects the caller pulled from
 * the dashboard snapshot (readyFromProjects); ones with a live invoice drop out here.
 */
export function invoicingPayload(q: Q, ready: readonly ReadyProject[], now: number): InvoicingResponse {
  const invoices = readInvoices(q);
  const deletedInvoices = readDeletedInvoices(q);
  return { now, invoices, deletedInvoices, deletedCount: deletedInvoices.length, ready: unifyReady(filterReady(ready, invoices)), summary: summarize(invoices, etToday(now)) };
}

/** The GET /api/invoicing/export.csv body. */
export const invoiceCsv = (q: Q, now: number): string => invoicesToCsv(readInvoices(q), etToday(now));
