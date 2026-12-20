// 3.0.2: prospects Marco adds in the dashboard. Additive table, sync never touches it;
// reads merge these rows over the synced snapshot in office-state. Pure SQL like tap-store,
// so scripts/test-manual-store.mjs runs the same statements against node:sqlite.
import type { Confidence, ProspectStatus } from '../src/dashboard-model';
import type { Q } from './tap-store';
import { currencyOr, timeZoneOr, type Currency } from '../src/intl';

export interface ManualProspect {
  id: string; name: string; area: string | null; status: ProspectStatus;
  confidence: Confidence | null; note: string | null; found: string; createdAt: number;
  test: boolean;
  website: string | null; contact: string | null; nextStep: string | null; nextStepDue: string | null;
  country: string | null; timezone: string; currency: Currency; language: string; phoneCode: string | null; addressCountry: string | null; asyncNote: string | null;
}

export function ensureManualSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS manual_prospect (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT, status TEXT NOT NULL,
    confidence TEXT, note TEXT, found TEXT NOT NULL, created_at INTEGER NOT NULL,
    client_id TEXT, input TEXT)`);
  q(`CREATE UNIQUE INDEX IF NOT EXISTS manual_prospect_client ON manual_prospect (client_id) WHERE client_id IS NOT NULL`);
  // 3.3 additive: website/contact/next step. Older code ignores them.
  const cols = (q(`PRAGMA table_info(manual_prospect)`) as { name: string }[]).map((c) => c.name);
  for (const [col, type] of [['website', 'TEXT'], ['contact', 'TEXT'], ['next_step', 'TEXT'], ['next_step_due', 'TEXT'], ['country','TEXT'], ['timezone','TEXT'], ['currency','TEXT'], ['language','TEXT'], ['phone_code','TEXT'], ['address_country','TEXT'], ['async_note','TEXT']] as const) {
    if (!cols.includes(col)) q(`ALTER TABLE manual_prospect ADD COLUMN ${col} ${type}`);
  }
  if (!cols.includes('test')) q(`ALTER TABLE manual_prospect ADD COLUMN test INTEGER NOT NULL DEFAULT 0`);
}

type Row = { id: string; name: string; area: string | null; status: string; confidence: string | null; note: string | null; found: string; created_at: number; test: number; website: string | null; contact: string | null; next_step: string | null; next_step_due: string | null; country:string|null; timezone:string|null; currency:string|null; language:string|null; phone_code:string|null; address_country:string|null; async_note:string|null };
const toManual = (r: Row): ManualProspect => ({
  id: r.id, name: r.name, area: r.area, status: r.status as ProspectStatus,
  confidence: r.confidence as Confidence | null, note: r.note, found: r.found, createdAt: Number(r.created_at),
  test: Number(r.test) === 1,
  website: r.website ?? null, contact: r.contact ?? null, nextStep: r.next_step ?? null, nextStepDue: r.next_step_due ?? null, country:r.country??'United States', timezone:timeZoneOr(r.timezone), currency:currencyOr(r.currency), language:r.language??'en', phoneCode:r.phone_code??'+1', addressCountry:r.address_country??r.country??'United States', asyncNote:r.async_note??null,
});

export const readManual = (q: Q): ManualProspect[] =>
  (q(`SELECT id, name, area, status, confidence, note, found, created_at, test, website, contact, next_step, next_step_due, country, timezone, currency, language, phone_code, address_country, async_note FROM manual_prospect ORDER BY created_at, id`) as Row[]).map(toManual);

export const manualByClientId = (q: Q, clientId: string): { prospect: ManualProspect; input: string } | null => {
  const r = (q(`SELECT id, name, area, status, confidence, note, found, created_at, test, website, contact, next_step, next_step_due, country, timezone, currency, language, phone_code, address_country, async_note, input FROM manual_prospect WHERE client_id = ?`, clientId) as (Row & { input: string })[])[0];
  return r ? { prospect: toManual(r), input: r.input } : null;
};

export function insertManual(q: Q, m: Omit<ManualProspect, 'createdAt' | 'test'> & { test?: boolean }, clientId: string | null, input: string, now: number): ManualProspect {
  const isTest = m.test === true;
  q(`INSERT INTO manual_prospect (id, name, area, status, confidence, note, found, created_at, test, client_id, input, website, contact, next_step, next_step_due, country, timezone, currency, language, phone_code, address_country, async_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    m.id, m.name, m.area, m.status, m.confidence, m.note, m.found, now, isTest ? 1 : 0, clientId, input, m.website ?? null, m.contact ?? null, m.nextStep ?? null, m.nextStepDue ?? null, m.country??null, m.timezone??'America/New_York', m.currency??'USD', m.language??'en', m.phoneCode??null, m.addressCountry??null, m.asyncNote??null);
  return { ...m, test: isTest, createdAt: now };
}

/** Permanent delete of a manual prospect removes its row; the tombstone still guards sync. */
export const deleteManual = (q: Q, id: string) => q(`DELETE FROM manual_prospect WHERE id = ?`, id);
