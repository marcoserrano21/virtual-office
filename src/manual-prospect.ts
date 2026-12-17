// 3.0.2: prospects Marco adds himself in the dashboard. They live in the Durable Object
// (manual_prospect), never in the synced snapshot, so an agent sync can never erase them.
// Marco and the agent are partners: agent outreach arrives by sync, Marco's adds arrive here,
// both show on the same board. Pure, shared by page, Worker and tests.
import { CONFIDENCE, PROSPECT_STATUSES, cleanText, type Confidence, type Prospect, type ProspectStatus, type Result } from './dashboard-model';
import { CLIENT_ID } from './dashboard-taps.ts';

export interface ProspectInput {
  name: string;
  area: string | null;
  status: ProspectStatus;
  confidence: Confidence | null;
  note: string | null;
  /** YYYY-MM-DD */
  found: string;
  clientId: string | null;
  /** Marco confirmed a same-name prospect is a different business. */
  allowDuplicate: boolean;
}

/** Duplicate check key: case, spacing and punctuation aside. */
export const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Stable id slug from the name; caller adds -2, -3 on collision. */
export function slugOf(name: string): string {
  const s = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return s || 'prospect';
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Today in ET as YYYY-MM-DD, for the found-date default and future check. */
export function etToday(now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

/** Validate an add-prospect body. Mirrors the synced prospect limits in dashboard-model. */
export function parseProspectInput(raw: unknown, now: number): Result<ProspectInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== 'string' || r.name.length > 160) return { ok: false, error: 'name is required' };
  const name = cleanText(r.name, 80);
  if (!name) return { ok: false, error: 'name is required' };
  const status = r.status === undefined || r.status === '' ? 'New' : (PROSPECT_STATUSES as readonly string[]).includes(r.status as string) ? (r.status as ProspectStatus) : null;
  if (!status) return { ok: false, error: `status must be one of ${PROSPECT_STATUSES.join(', ')}` };
  const confidence = r.confidence === undefined || r.confidence === '' || r.confidence === null ? null
    : (CONFIDENCE as readonly string[]).includes(r.confidence as string) ? (r.confidence as Confidence) : undefined;
  if (confidence === undefined) return { ok: false, error: `confidence must be one of ${CONFIDENCE.join(', ')}` };
  for (const [f, max] of [['area', 160], ['note', 400]] as const) {
    if (r[f] !== undefined && r[f] !== null && (typeof r[f] !== 'string' || (r[f] as string).length > max)) return { ok: false, error: `${f} is too long` };
  }
  let found = etToday(now);
  if (r.found !== undefined && r.found !== null && r.found !== '') {
    if (typeof r.found !== 'string' || !DATE.test(r.found) || Number.isNaN(Date.parse(`${r.found}T12:00:00Z`))) return { ok: false, error: 'found must be a date like 2026-12-17' };
    // ET today plus one day of slack for timezone edges; no future-dated finds.
    const limit = etToday(now + 24 * 60 * 60 * 1000);
    if (r.found > limit) return { ok: false, error: 'found cannot be in the future' };
    found = r.found;
  }
  if (r.clientId !== undefined && (typeof r.clientId !== 'string' || !CLIENT_ID.test(r.clientId))) return { ok: false, error: 'clientId must be 16 to 64 letters, digits, - or _' };
  return {
    ok: true,
    value: {
      name, area: cleanText(r.area, 80), status, confidence, note: cleanText(r.note, 200), found,
      clientId: typeof r.clientId === 'string' ? r.clientId : null,
      allowDuplicate: r.allowDuplicate === true,
    },
  };
}

/** Same-input check for clientId retries. */
export const prospectSig = (i: ProspectInput) => JSON.stringify([i.name, i.area, i.status, i.confidence, i.note, i.found]);

/** A stored manual row as a board prospect. */
export const manualToProspect = (m: { id: string; name: string; area: string | null; status: ProspectStatus; confidence: Confidence | null; note: string | null; found: string }): Prospect => ({
  id: m.id, name: m.name, area: m.area, status: m.status, found: m.found, by: 'Marco', note: m.note,
  confidence: m.confidence, test: false, source: 'Added in dashboard', hasBody: false,
});
