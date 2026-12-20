// 3.0.2: invoicing. Pure model shared by the page, the Worker and the tests
// (scripts/test-invoicing.mjs). No imports, so plain node can load it with type stripping.
//
// Rules that live here and nowhere else:
// - Money is integer cents. Dollars only exist at the edges (parseMoneyToCents, formatMoney).
// - Stored status is draft | sent | paid | void. "overdue" is never stored: a sent invoice
//   whose due date is before today (ET) displays as overdue and counts in the summary.
// - Transitions: draft -> sent -> paid, draft | sent -> void. Paid and void are terminal.
//   There is no draft -> paid shortcut and no way back.
// - Validation is strict: unknown keys, wrong types and over-long text are refused, never
//   silently trimmed into shape. Paid fields can only be set by the paid transition.
import { cleanIntl, currencyOr, formatCurrencyMinor, minorToInput, timeZoneOr, type Currency } from './intl.ts';
export type { Currency };
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const err = (error: string): Result<never> => ({ ok: false, error });

export const INVOICE_STATUSES = ['draft', 'sent', 'paid', 'void'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type DisplayStatus = InvoiceStatus | 'overdue';
export const DISPLAY_STATUSES = ['draft', 'sent', 'overdue', 'paid', 'void'] as const;

export const PAY_METHODS = ['stripe', 'ach', 'card', 'cash', 'check', 'other'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABEL: Record<PayMethod, string> = {
  stripe: 'Stripe', ach: 'Bank transfer (ACH)', card: 'Card', cash: 'Cash', check: 'Check', other: 'Other',
};

/** $1,000,000.00, the same ceiling as the revenue goal. */
export const MAX_AMOUNT_CENTS = 100_000_000;
/** Default payment terms when a create body leaves the due date out. */
export const DEFAULT_TERMS_DAYS = 14;

/** 3.3: one billed line. qty may be fractional (hours); rate is integer cents. */
export interface LineItem { description: string; qty: number; rateCents: number }
export const lineTotalCents = (items: readonly LineItem[]): number =>
  items.reduce((a, i) => a + Math.round(i.qty * i.rateCents), 0);
/** An invoice's lines: stored items, or one line from description + amount (pre-3.3 rows). */
export const invoiceLines = (inv: Pick<Invoice, 'description' | 'amountCents' | 'lineItems'>): LineItem[] =>
  inv.lineItems?.length ? inv.lineItems : [{ description: inv.description, qty: 1, rateCents: inv.amountCents }];

export interface Invoice {
  id: number;
  /** INV-YYYY-####, sequential per issued year, never reused (void keeps its number). */
  number: string;
  client: string;
  /** "project:<id>" when the invoice came from a dashboard project, else null. */
  projectKey: string | null;
  projectTitle: string | null;
  description: string;
  amountCents: number;
  /** YYYY-MM-DD */
  issuedDate: string;
  /** YYYY-MM-DD, never before issuedDate. */
  dueDate: string;
  status: InvoiceStatus;
  /** YYYY-MM-DD, set only by the paid transition. */
  paidDate: string | null;
  payMethod: PayMethod | null;
  payRef: string | null;
  /** 3.2: optional https payment link Marco pastes (e.g. Stripe). Null = none;
   *  the letter only shows Pay online when this is set. Never invented. */
  paymentLink: string | null;
  /** 3.3: billed lines; amountCents is always their total. Null on pre-3.3 rows. */
  lineItems: LineItem[] | null;
  /** 3.3: linked job id when this invoice belongs to a job, else null. */
  jobId: number | null;
  /** 3.4: deposit | final when linked to a job half, else null. */
  jobKind?: 'deposit' | 'final' | null;
  /** 3.4.6: true when linked to a sample/test job; excluded from totals and scorecards. */
  test?: boolean;
  notes: string | null;
  currency?: Currency; country?: string|null; timezone?: string; language?: string; phoneCode?: string|null; addressCountry?: string|null; asyncNote?: string|null; taxNote?: string|null; paymentNote?: string|null;
  createdAt: number;
  updatedAt: number;
  /** 3.4.9: soft-delete tombstone; row, number and audit stay, lists/totals exclude it. */
  deletedAt?: number | null;
}

/** A delivered project with no live invoice yet: the page's "Ready to invoice" list. */
export interface ReadyProject {
  /** project:<id> for dashboard projects; job:<id>:<kind> for job invoices */
  projectKey: string;
  projectTitle: string;
  client: string | null;
  /** From the project's recorded value (dollars in the snapshot), null when none was recorded. */
  amountCents: number | null;
  updated: string | null;
  /** 3.2: unified Ready list: dashboard projects and job deposit/final halves */
  source?: 'project' | 'job';
  jobId?: number;
  invoiceKind?: 'deposit' | 'final';
}

export interface InvoiceSummary {
  /** Sent and not yet paid, overdue included. */
  outstandingCents: number;
  outstandingCount: number;
  /** The overdue slice of outstanding. */
  overdueCents: number;
  overdueCount: number;
  /** Paid, by paidDate in the current ET month / year. */
  paidMonthCents: number;
  paidMonthCount: number;
  paidYearCents: number;
  paidYearCount: number;
  draftCents: number;
  draftCount: number;
  /** 3.3: all-time collected (paid), the same total Scorecards counts. */
  collectedCents: number;
  collectedCount: number;
  byCurrency?: {currency:Currency;outstandingMinor:number;collectedMinor:number;draftMinor:number;count:number}[];
}
/** 3.3: a client the picker offers, from prospects, projects and jobs. */
export interface ClientOption {
  name: string;
  source: 'prospect' | 'project' | 'job';
  projectKey: string | null;
  projectTitle: string | null;
  jobId: number | null;
  currency?: Currency;
  country?: string | null;
  timezone?: string;
  language?: string;
  phoneCode?: string | null;
  addressCountry?: string | null;
  asyncNote?: string | null;
  sprint?: string | null;
  priceCents?: number | null;
}

/** What GET /api/invoicing returns. No audit log: that stays in the office. */
export interface DeletedInvoiceSummary {
  id: number; number: string; client: string; amountCents: number; currency: Currency;
  status: InvoiceStatus; test: boolean; jobId: number | null; deletedAt: number;
}

export interface InvoicingResponse {
  now: number;
  invoices: Invoice[];
  /** 3.4.9: tombstones retained for audit/sequence integrity, excluded everywhere else. */
  deletedInvoices?: DeletedInvoiceSummary[];
  deletedCount?: number;
  ready: ReadyProject[];
  summary: InvoiceSummary;
  /** 3.3: client picker options + jobs for create/link. Older offices omit them. */
  clients?: ClientOption[];
  jobs?: { id: number; client: string; sprint: string; status: string; priceCents: number }[];
  /** 3.4: job halves suppressed from Ready because a void invoice exists; Marco can explicitly Re-issue. */
  voidedReady?: ReadyProject[];
}

// ---------- dates (ET) ----------

/** A real calendar day between 2000 and 2100, YYYY-MM-DD. */
export function validDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Today in ET as YYYY-MM-DD. Overdue, paid-this-month and every default run on this. */
export function etToday(now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

/** A YYYY-MM-DD day plus n days (n may be negative). UTC math, so DST never shifts it. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------- money ----------

/**
 * Dollars typed by a person ("$1,250", "1250.5", "750.00") to integer cents.
 * Refuses negatives, more than two decimals, exponent notation and anything non-numeric.
 */
export function parseMoneyToCents(raw: unknown): Result<number> {
  if (typeof raw !== 'string') return err('amount must be typed like 1250 or 1250.50');
  const s = raw.trim().replace(/^\$\s*/, '').replace(/,/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return err('amount must be a dollar amount like 1250 or 1250.50');
  const [dollars, cents = ''] = s.split('.');
  const total = Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
  if (total < 1) return err('amount must be more than $0');
  if (total > MAX_AMOUNT_CENTS) return err(`amount must be at most ${formatMoney(MAX_AMOUNT_CENTS)}`);
  return { ok: true, value: total };
}

/** 125050 -> "$1,250.50". Always shows cents: an invoice amount is exact. */
export function formatMoney(cents: number, currency: Currency='USD'): string { if(currency!=='USD') return formatCurrencyMinor(cents,currency);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, '0')}`;
}

/** 125050 -> "1250.50", for prefilling the amount field. */
export const centsToInput = (cents: number, currency: Currency='USD'): string => minorToInput(cents,currency);

// ---------- status ----------

export const TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  draft: ['sent', 'void'],
  sent: ['paid', 'void'],
  paid: [],
  void: [],
};
export const canTransition = (from: InvoiceStatus, to: InvoiceStatus): boolean => TRANSITIONS[from].includes(to);

export const isOverdue = (inv: Pick<Invoice, 'status' | 'dueDate'>, today: string): boolean =>
  inv.status === 'sent' && inv.dueDate < today;

/** The status the page and the CSV show: stored status, with sent-past-due read as overdue. */
export const displayStatus = (inv: Pick<Invoice, 'status' | 'dueDate'>, today: string): DisplayStatus =>
  isOverdue(inv, today) ? 'overdue' : inv.status;

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  draft: 'Draft', sent: 'Sent', overdue: 'Overdue', paid: 'Paid', void: 'Void',
};

/** 3.4.9: draft/sent/void and sample invoices are editable; real paid is locked. */
export const canEditInvoice = (inv: Pick<Invoice, 'status' | 'test' | 'deletedAt'>): boolean =>
  !inv.deletedAt && (inv.test === true || inv.status !== 'paid');
/** Real sent/paid deletion needs the exact number typed; sample/draft/void confirm once. */
export const deleteNeedsTypedNumber = (inv: Pick<Invoice, 'status' | 'test'>): boolean =>
  inv.test !== true && (inv.status === 'sent' || inv.status === 'paid');
export function parseInvoiceDeleteInput(raw: unknown): Result<{ confirmNumber: string }> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['confirmNumber']);
  if (unknown) return err(unknown);
  if (typeof raw.confirmNumber !== 'string' || !/^INV-\d{4}-\d{4,}$/.test(raw.confirmNumber)) {
    return err('confirmNumber must be the exact invoice number');
  }
  return { ok: true, value: { confirmNumber: raw.confirmNumber } };
}

/** INV-2026-0007. Past 9999 the number just grows a digit; it never wraps or reuses. */
export const invoiceNumber = (year: number, seq: number): string => `INV-${year}-${String(seq).padStart(4, '0')}`;

// ---------- input validation ----------

export interface InvoiceInput {
  client: string;
  projectKey: string | null;
  projectTitle: string | null;
  description: string;
  amountCents: number;
  issuedDate: string;
  dueDate: string;
  /** A new invoice starts as a draft, or already sent. Paid only happens by transition. */
  status: 'draft' | 'sent';
  paymentLink: string | null;
  lineItems: LineItem[] | null;
  notes: string | null;
  currency: Currency; country:string|null; timezone:string; language:string; phoneCode:string|null; addressCountry:string|null; asyncNote:string|null; taxNote:string|null; paymentNote:string|null;
  /** The page's own id for this create, so a retry returns the first invoice (like taps). */
  clientId: string | null;
}

/** A full edit of the editable fields. Status and number are never edited here. */
export type InvoiceEditInput = Omit<InvoiceInput, 'status' | 'clientId'>;

export interface StatusInput {
  status: 'sent' | 'paid' | 'void';
  /** paid only; defaults to today ET. */
  paidDate: string | null;
  /** paid only, required there. */
  payMethod: PayMethod | null;
  /** paid only, optional (a Stripe payment id, a check number...). */
  payRef: string | null;
  /** sent only: stamp a different issued date as it goes out. */
  issuedDate: string | null;
}

const PROJECT_KEY = /^project:[a-z0-9][a-z0-9-]{0,79}$/;
const CLIENT_ID = /^[A-Za-z0-9_-]{16,64}$/;
const LIMITS = { client: 80, projectTitle: 120, description: 500, notes: 1000, payRef: 80, taxNote:500, paymentNote:500 } as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function noUnknown(r: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const k of Object.keys(r)) if (!allowed.includes(k)) return `unknown field: ${k}`;
  return null;
}

/**
 * One line of plain text: control and bidi characters become spaces, runs of whitespace
 * collapse. Unlike the synced dashboard text this keeps links, emails and references as
 * typed, because Marco writes these himself and a payRef is meant to be exact.
 */
function cleanLine(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Description and notes may keep their line breaks; everything else about them is cleaned. */
function cleanBlock(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function textField(r: Record<string, unknown>, field: keyof typeof LIMITS, required: boolean): Result<string | null> {
  const raw = r[field];
  if (raw === undefined || raw === null || raw === '') {
    return required ? err(`${field} is required`) : { ok: true, value: null };
  }
  if (typeof raw !== 'string') return err(`${field} must be text`);
  const max = LIMITS[field];
  if (raw.length > max * 2 + 100) return err(`${field} must be at most ${max} characters`);
  const value = field === 'description' || field === 'notes' ? cleanBlock(raw) : cleanLine(raw);
  if (!value) return required ? err(`${field} is required`) : { ok: true, value: null };
  if (value.length > max) return err(`${field} must be at most ${max} characters`);
  return { ok: true, value };
}

function amountField(r: Record<string, unknown>): Result<number> {
  const v = r.amountCents;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > MAX_AMOUNT_CENTS) {
    return err(`amountCents must be a whole number of cents from 1 to ${MAX_AMOUNT_CENTS}`);
  }
  return { ok: true, value: v };
}

function projectFields(r: Record<string, unknown>): Result<{ projectKey: string | null; projectTitle: string | null }> {
  const key = r.projectKey;
  if (key !== undefined && key !== null && key !== '' && (typeof key !== 'string' || !PROJECT_KEY.test(key))) {
    return err('projectKey must look like project:<id>');
  }
  const title = textField(r, 'projectTitle', false);
  if (!title.ok) return title;
  const projectKey = typeof key === 'string' && key ? key : null;
  if (projectKey && !title.value) return err('projectTitle is required with a projectKey');
  return { ok: true, value: { projectKey, projectTitle: title.value } };
}

function datePair(r: Record<string, unknown>, now: number, defaults: boolean): Result<{ issuedDate: string; dueDate: string }> {
  let issuedDate = etToday(now);
  if (r.issuedDate !== undefined && r.issuedDate !== null && r.issuedDate !== '') {
    if (!validDay(r.issuedDate)) return err('issuedDate must be a real day, YYYY-MM-DD');
    issuedDate = r.issuedDate;
  } else if (!defaults) return err('issuedDate is required');
  let dueDate = addDays(issuedDate, DEFAULT_TERMS_DAYS);
  if (r.dueDate !== undefined && r.dueDate !== null && r.dueDate !== '') {
    if (!validDay(r.dueDate)) return err('dueDate must be a real day, YYYY-MM-DD');
    dueDate = r.dueDate;
  } else if (!defaults) return err('dueDate is required');
  if (dueDate < issuedDate) return err('dueDate cannot be before issuedDate');
  return { ok: true, value: { issuedDate, dueDate } };
}

const EDITABLE = ['client', 'projectKey', 'projectTitle', 'description', 'amountCents', 'issuedDate', 'dueDate', 'notes', 'paymentLink', 'lineItems','currency','country','timezone','language','phoneCode','addressCountry','asyncNote','taxNote','paymentNote'] as const;

/** 3.2: a payment link must be a real https URL, no credentials, no spaces. */
export function parsePaymentLink(raw: unknown): Result<string | null> {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'string' || raw.length > 500 || /\s/.test(raw)) return err('paymentLink must be an https link of at most 500 characters');
  let u: URL;
  try { u = new URL(raw); } catch { return err('paymentLink must be a valid https link'); }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) {
    return err('paymentLink must be an https link (no http, no embedded credentials)');
  }
  return { ok: true, value: u.toString() };
}

/** 3.3: validate billed lines. 1 to 20 lines, qty 0.01..9999, rate 1 cent..max. */
export function parseLineItems(raw: unknown): Result<LineItem[] | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) return err('lineItems must be a list of 1 to 20 lines');
  const out: LineItem[] = [];
  for (const [i, row] of raw.entries()) {
    if (!isObj(row)) return err(`lineItems[${i}] must be an object`);
    const unknown = noUnknown(row, ['description', 'qty', 'rateCents']);
    if (unknown) return err(`lineItems[${i}]: ${unknown}`);
    const d = typeof row.description === 'string' ? cleanLine(row.description) : '';
    if (!d || d.length > 200) return err(`lineItems[${i}].description must be 1 to 200 characters`);
    const qty = row.qty;
    if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0 || qty > 9999 || Math.round(qty * 100) !== qty * 100) {
      return err(`lineItems[${i}].qty must be a number like 1 or 2.5`);
    }
    const rate = row.rateCents;
    if (typeof rate !== 'number' || !Number.isInteger(rate) || rate < 1 || rate > MAX_AMOUNT_CENTS) {
      return err(`lineItems[${i}].rateCents must be a whole number of cents`);
    }
    out.push({ description: d, qty, rateCents: rate });
  }
  if (lineTotalCents(out) > MAX_AMOUNT_CENTS) return err('lineItems total is too large');
  return { ok: true, value: out };
}

function parseEditable(r: Record<string, unknown>, now: number, defaults: boolean): Result<InvoiceEditInput> {
  const client = textField(r, 'client', true);
  if (!client.ok) return client;
  const description = textField(r, 'description', true);
  if (!description.ok) return description;
  const notes = textField(r, 'notes', false);
  if (!notes.ok) return notes;
  const paymentLink = parsePaymentLink(r.paymentLink);
  if (!paymentLink.ok) return paymentLink;
  const project = projectFields(r);
  if (!project.ok) return project;
  const lines = parseLineItems(r.lineItems);
  if (!lines.ok) return lines;
  const amount = lines.value ? { ok: true as const, value: lineTotalCents(lines.value) } : amountField(r);
  if (!amount.ok) return amount;
  if (lines.value && r.amountCents !== undefined && r.amountCents !== amount.value) {
    return err('amountCents must equal the line items total');
  }
  const dates = datePair(r, now, defaults);
  if (!dates.ok) return dates;
  return {
    ok: true,
    value: {
      client: client.value!, description: description.value!, notes: notes.value, paymentLink: paymentLink.value, lineItems: lines.value,
      ...project.value, amountCents: amount.value, ...dates.value, ...cleanIntl(r), taxNote:textField(r,'taxNote',false).ok?(textField(r,'taxNote',false) as any).value:null, paymentNote:textField(r,'paymentNote',false).ok?(textField(r,'paymentNote',false) as any).value:null,
    },
  };
}

/** Validate a create body (POST /api/invoicing). Dates default to today ET and +14 days. */
export function parseInvoiceInput(raw: unknown, now: number): Result<InvoiceInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, [...EDITABLE, 'status', 'clientId', 'paidDate', 'payMethod', 'payRef']);
  if (unknown) return err(unknown);
  if (raw.paidDate != null || raw.payMethod != null || raw.payRef != null) {
    return err('paidDate, payMethod and payRef are set when the invoice is marked paid');
  }
  const status = raw.status === undefined || raw.status === '' ? 'draft' : raw.status;
  if (status !== 'draft' && status !== 'sent') return err('a new invoice starts as draft or sent');
  if (raw.clientId !== undefined && raw.clientId !== null && (typeof raw.clientId !== 'string' || !CLIENT_ID.test(raw.clientId))) {
    return err('clientId must be 16 to 64 letters, digits, - or _');
  }
  const base = parseEditable(raw, now, true);
  if (!base.ok) return base;
  return { ok: true, value: { ...base.value, status, clientId: typeof raw.clientId === 'string' ? raw.clientId : null } };
}

/** Validate an edit body (PUT /api/invoicing/<id>): every editable field, no status. */
export function parseInvoiceEditInput(raw: unknown, now: number): Result<InvoiceEditInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  if ('status' in raw) return err('status changes go through POST /api/invoicing/<id>/status');
  const unknown = noUnknown(raw, EDITABLE);
  if (unknown) return err(unknown);
  return parseEditable(raw, now, false);
}

/** Validate a status body (POST /api/invoicing/<id>/status). Transition legality is applyStatus. */
export function parseStatusInput(raw: unknown, now: number): Result<StatusInput> {
  if (!isObj(raw)) return err('body must be a JSON object');
  const unknown = noUnknown(raw, ['status', 'paidDate', 'payMethod', 'payRef', 'issuedDate']);
  if (unknown) return err(unknown);
  const status = raw.status;
  if (status !== 'sent' && status !== 'paid' && status !== 'void') return err('status must be sent, paid or void');
  const out: StatusInput = { status, paidDate: null, payMethod: null, payRef: null, issuedDate: null };
  if (status === 'paid') {
    if (raw.issuedDate != null) return err('issuedDate is only set when an invoice is sent');
    if (typeof raw.payMethod !== 'string' || !(PAY_METHODS as readonly string[]).includes(raw.payMethod)) {
      return err(`payMethod must be one of ${PAY_METHODS.join(', ')}`);
    }
    out.payMethod = raw.payMethod as PayMethod;
    if (raw.paidDate !== undefined && raw.paidDate !== null && raw.paidDate !== '') {
      if (!validDay(raw.paidDate)) return err('paidDate must be a real day, YYYY-MM-DD');
      out.paidDate = raw.paidDate;
    } else out.paidDate = etToday(now);
    const ref = textField(raw, 'payRef', false);
    if (!ref.ok) return ref;
    out.payRef = ref.value;
  } else {
    if (raw.paidDate != null || raw.payMethod != null || raw.payRef != null) {
      return err('paidDate, payMethod and payRef only come with status paid');
    }
    if (status === 'sent' && raw.issuedDate !== undefined && raw.issuedDate !== null && raw.issuedDate !== '') {
      if (!validDay(raw.issuedDate)) return err('issuedDate must be a real day, YYYY-MM-DD');
      out.issuedDate = raw.issuedDate;
    } else if (status === 'void' && raw.issuedDate != null) {
      return err('issuedDate is only set when an invoice is sent');
    }
  }
  return { ok: true, value: out };
}

/**
 * Apply a validated status change to an invoice, or say why not. Pure: the store writes
 * what this returns and audits it. Cross-date rules live here because they need the invoice.
 */
export function applyStatus(inv: Invoice, input: StatusInput, today: string): Result<Invoice> {
  if (!canTransition(inv.status, input.status)) {
    return err(`a ${inv.status} invoice cannot become ${input.status}`);
  }
  if (input.status === 'sent') {
    const issuedDate = input.issuedDate ?? inv.issuedDate;
    if (inv.dueDate < issuedDate) return err('dueDate cannot be before issuedDate; edit the due date first');
    return { ok: true, value: { ...inv, status: 'sent', issuedDate } };
  }
  if (input.status === 'paid') {
    const paidDate = input.paidDate ?? today;
    if (paidDate < inv.issuedDate) return err('paidDate cannot be before issuedDate');
    if (paidDate > today) return err('paidDate cannot be in the future');
    return { ok: true, value: { ...inv, status: 'paid', paidDate, payMethod: input.payMethod, payRef: input.payRef } };
  }
  return { ok: true, value: { ...inv, status: 'void' } };
}

/** Which editable fields an edit actually changes, for the audit log. Empty means a no-op. */
export function changedFields(before: Invoice, edit: InvoiceEditInput): string[] {
  return EDITABLE.filter((f) => JSON.stringify(before[f]) !== JSON.stringify(edit[f]));
}

/** Same-input check for clientId retries on create. */
export const invoiceSig = (i: InvoiceInput): string =>
  JSON.stringify([i.client, i.projectKey, i.projectTitle, i.description, i.amountCents, i.issuedDate, i.dueDate, i.status, i.notes, i.paymentLink, i.lineItems, i.currency,i.country,i.timezone,i.language,i.phoneCode,i.addressCountry,i.asyncNote,i.taxNote,i.paymentNote]);

// ---------- summary, ready list, list filtering ----------

export function summarize(invoices: readonly Invoice[], today: string): InvoiceSummary {
  const s: InvoiceSummary = {
    outstandingCents: 0, outstandingCount: 0, overdueCents: 0, overdueCount: 0,
    paidMonthCents: 0, paidMonthCount: 0, paidYearCents: 0, paidYearCount: 0,
    draftCents: 0, draftCount: 0, collectedCents: 0, collectedCount: 0,
  };
  const month = today.slice(0, 7), year = today.slice(0, 4);
  for (const inv of invoices) {
    if (inv.deletedAt || inv.test) continue;
    if (inv.status === 'sent') {
      s.outstandingCents += inv.amountCents;
      s.outstandingCount++;
      if (isOverdue(inv, today)) { s.overdueCents += inv.amountCents; s.overdueCount++; }
    } else if (inv.status === 'draft') {
      s.draftCents += inv.amountCents;
      s.draftCount++;
    } else if (inv.status === 'paid') {
      s.collectedCents += inv.amountCents; s.collectedCount++;
      if (!inv.paidDate) continue;
      if (inv.paidDate.startsWith(year)) { s.paidYearCents += inv.amountCents; s.paidYearCount++; }
      if (inv.paidDate.startsWith(month)) { s.paidMonthCents += inv.amountCents; s.paidMonthCount++; }
    }
    // void counts nowhere
  }
  const groups=new Map<Currency,any>(); for(const inv of invoices){if(inv.deletedAt||inv.status==='void'||inv.test)continue;const c=currencyOr(inv.currency);const g=groups.get(c)||{currency:c,outstandingMinor:0,collectedMinor:0,draftMinor:0,count:0};g.count++;if(inv.status==='sent')g.outstandingMinor+=inv.amountCents;if(inv.status==='paid')g.collectedMinor+=inv.amountCents;if(inv.status==='draft')g.draftMinor+=inv.amountCents;groups.set(c,g)} s.byCurrency=[...groups.values()];
  return s;
}

/** The slice of a dashboard project the ready list needs (structural, no dashboard import). */
export interface ProjectLike {
  id: string;
  title: string;
  client: string | null;
  stage: string;
  /** Recorded value in dollars, or null. */
  value: number | null;
  updated: string | null;
  test: boolean;
}

/**
 * Completed projects ready to invoice: stage Delivered, test rows left out.
 * "Closed" is not completed work (it can mean lost or shelved), so it stays off the list.
 */
export function readyFromProjects(projects: readonly ProjectLike[]): ReadyProject[] {
  return projects
    .filter((p) => (p.stage === 'Delivered' || p.stage === 'Closed') && !p.test)
    .map((p) => ({
      projectKey: `project:${p.id}`,
      projectTitle: p.title,
      client: p.client,
      amountCents: typeof p.value === 'number' && p.value > 0 ? Math.round(p.value * 100) : null,
      updated: p.updated,
    }));
}

/** Drop ready projects that already have a live (non-void) invoice. Voiding frees the project. */
export function filterReady(ready: readonly ReadyProject[], invoices: readonly Invoice[]): ReadyProject[] {
  const invoiced = new Set(invoices.filter((i) => !i.deletedAt && i.status !== 'void' && i.projectKey).map((i) => i.projectKey));
  return ready.filter((r) => r.source === 'job' || !invoiced.has(r.projectKey));
}

/** The slice of a job the ready list needs (structural, no job import). */
export interface JobLike {
  job: { id: number; client: string; sprint: string; priceCents: number; status: string; updatedAt: number; test?: boolean };
  invoices: { kind: 'deposit' | 'final' | null; status: string; deletedAt?: number | null }[];
}

/**
 * 3.2/3.4: job halves ready to invoice. Deposit is ready as soon as the job exists
 * with no deposit invoice (live OR void); final is ready once the job is Delivered (or
 * Closed) with no final invoice (live OR void). Voided job halves are suppressed here
 * unless Marco explicitly chooses Re-issue. Amounts are the 50/50 split.
 */
const SPRINT_TITLES: Record<string, string> = {
  discovery: 'Discovery Sprint', design: 'Design Sprint', launch: 'Launch Sprint', marketing: 'Marketing Strategy (internal, unconfirmed)',
};
export function readyFromJobs(jobs: readonly JobLike[]): ReadyProject[] {
  const out: ReadyProject[] = [];
  for (const full of jobs) {
    const { job } = full;
    if (job.test) continue;
    if (job.status === 'Closed' && !full.invoices.some((i) => i.kind === 'deposit' && i.status !== 'void')) continue;
    const deposit = Math.floor(job.priceCents / 2);
    const halves: { kind: 'deposit' | 'final'; amountCents: number; ready: boolean }[] = [
      { kind: 'deposit', amountCents: deposit, ready: true },
      { kind: 'final', amountCents: job.priceCents - deposit, ready: job.status === 'Delivered' || job.status === 'Closed' },
    ];
    for (const h of halves) {
      if (!h.ready) continue;
      if (full.invoices.some((i) => i.kind === h.kind)) continue;
      out.push({
        projectKey: `job:${job.id}:${h.kind}`,
        projectTitle: `${SPRINT_TITLES[job.sprint] ?? job.sprint} ${h.kind} invoice`,
        client: job.client,
        amountCents: h.amountCents,
        updated: null,
        source: 'job', jobId: job.id, invoiceKind: h.kind,
      });
    }
  }
  return out;
}

/** 3.4: job halves suppressed from Ready because a void invoice exists (and no live one replaced it). */
export function voidedReadyFromJobs(jobs: readonly JobLike[]): ReadyProject[] {
  const out: ReadyProject[] = [];
  for (const full of jobs) {
    const { job } = full;
    if (job.test) continue;
    const deposit = Math.floor(job.priceCents / 2);
    const halves: { kind: 'deposit' | 'final'; amountCents: number }[] = [
      { kind: 'deposit', amountCents: deposit },
      { kind: 'final', amountCents: job.priceCents - deposit },
    ];
    for (const h of halves) {
      const hasLive = full.invoices.some((i) => i.kind === h.kind && !i.deletedAt && i.status !== 'void');
      const hasVoid = full.invoices.some((i) => i.kind === h.kind && (i.status === 'void' || !!i.deletedAt));
      if (!hasVoid || hasLive) continue;
      out.push({
        projectKey: `job:${job.id}:${h.kind}`,
        projectTitle: `${SPRINT_TITLES[job.sprint] ?? job.sprint} ${h.kind} invoice`,
        client: job.client,
        amountCents: h.amountCents,
        updated: null,
        source: 'job', jobId: job.id, invoiceKind: h.kind,
      });
    }
  }
  return out;
}

/** One Ready list, jobs and projects together, biggest amount first. */
export function unifyReady(ready: readonly ReadyProject[]): ReadyProject[] {
  return [...ready].sort((a, b) => (b.amountCents ?? -1) - (a.amountCents ?? -1)
    || String(a.client ?? '').localeCompare(String(b.client ?? '')));
}

/** Search (number, client, project, description, payRef) plus a display-status filter. */
export const INVOICE_PAGE_SIZE = 10;
export function paginateInvoices<T>(items: T[], page: number, pageSize = INVOICE_PAGE_SIZE) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = total ? (current - 1) * pageSize : 0;
  const shown = items.slice(start, start + pageSize);
  return { shown, page: current, pages, total, from: total ? start + 1 : 0, to: start + shown.length };
}

export function filterInvoices(
  invoices: readonly Invoice[],
  opts: { query?: string; status?: DisplayStatus | ''; today: string },
): Invoice[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  return invoices.filter((inv) => {
    if (inv.deletedAt) return false;
    if (opts.status && displayStatus(inv, opts.today) !== opts.status) return false;
    if (!q) return true;
    const hay = [inv.number, inv.client, inv.projectTitle ?? '', inv.description, inv.payRef ?? '', inv.notes ?? '']
      .join('\n').toLowerCase();
    return q.split(/\s+/).every((word) => hay.includes(word));
  });
}

// ---------- CSV ----------

const CSV_HEADER = [
  'number', 'client', 'project_key', 'project_title', 'description', 'amount_cents', 'amount',
  'issued_date', 'due_date', 'status', 'paid_date', 'pay_method', 'pay_ref', 'payment_link', 'notes',
  'created_at', 'updated_at','currency','country','timezone','language','phone_code','address_country','tax_note','payment_note','async_note',
] as const;

/** Quote when needed, double inner quotes, and defuse spreadsheet formulas (=, +, -, @). */
function csvCell(v: string | number | null): string {
  let s = v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The export: one row per invoice, oldest first, display status (overdue spelled out). */
export function invoicesToCsv(invoices: readonly Invoice[], today: string): string {
  const rows = invoices.filter((inv) => !inv.deletedAt)
    .sort((a, b) => a.id - b.id)
    .map((inv) => [
      inv.number, inv.client, inv.projectKey, inv.projectTitle, inv.description,
      inv.amountCents, centsToInput(inv.amountCents,currencyOr(inv.currency)), inv.issuedDate, inv.dueDate,
      displayStatus(inv, today), inv.paidDate, inv.payMethod, inv.payRef, inv.paymentLink, inv.notes,
      new Date(inv.createdAt).toISOString(), new Date(inv.updatedAt).toISOString(), currencyOr(inv.currency), inv.country??null, timeZoneOr(inv.timezone), inv.language??'en', inv.phoneCode??null, inv.addressCountry??null, inv.taxNote??null, inv.paymentNote??null, inv.asyncNote??null,
    ].map(csvCell).join(','));
  return [CSV_HEADER.join(','), ...rows].join('\r\n') + '\r\n';
}
