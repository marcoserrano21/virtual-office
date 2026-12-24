// 2.2: the pipeline board. Columns come from this config (shared by the page and the Worker), so a
// stage change is a config edit plus its tests, never UI code. Pure, no DOM: node tests it.
//
// Dashboard moves and edits live in the Durable Object (card_log), never in the synced files, so a
// sync can't erase them. Each op stores the file's value at the time (its base). At read time a
// three-way check runs per field: file unchanged since the op -> the dashboard value shows; file
// now equals the dashboard value -> converged; file changed to something else -> a conflict that
// Marco settles ("Keep my move" or "Use the brief"). Nothing resolves on its own.
import { CONFIDENCE, PROJECT_STAGES, PROSPECT_STATUSES, cleanText, type DashboardSnapshot, type Prospect, type Project, type Result } from './dashboard-model';
import { CLIENT_ID } from './dashboard-taps.ts';

export interface Column { id: string; label: string; statuses: readonly string[]; drop: readonly string[] }
/** Frieren's 4-column stage map (Nov 28, 10:15 PM) and the Projects tab. The files keep all 7 statuses. */
export const BOARDS: Record<'prospect' | 'project', readonly Column[]> = {
  prospect: [
    { id: 'review', label: 'To review', statuses: ['New', 'In review'], drop: ['In review'] },
    { id: 'recommended', label: 'Bench / parked', statuses: ['Recommended'], drop: ['Recommended'] },
    { id: 'reaching', label: 'Reaching out', statuses: ['Outreach drafted', 'Contacted', 'Replied', 'Proposal'], drop: ['Contacted', 'Replied', 'Proposal'] },
    { id: 'closed', label: 'Closed', statuses: ['Won', 'Not a fit', 'Dropped'], drop: ['Won', 'Not a fit', 'Dropped'] },
  ],
  project: [
    { id: 'proposal', label: 'Proposal', statuses: ['Scoping', 'Proposal', 'Proposal sent'], drop: ['Proposal'] },
    { id: 'active', label: 'Active', statuses: ['Active', 'Paused'], drop: ['Active'] },
    { id: 'done', label: 'Done', statuses: ['Delivered', 'Closed'], drop: ['Delivered', 'Closed'] },
  ],
};
export type BoardKind = keyof typeof BOARDS;
export const columnOf = (kind: BoardKind, status: string) => BOARDS[kind].find((c) => c.statuses.includes(status)) ?? null;
const STATUSES: Record<BoardKind, readonly string[]> = { prospect: PROSPECT_STATUSES, project: PROJECT_STAGES };

/** 3.4: active pipeline order for forward-only auto-advance. Not a fit / Dropped are terminal losses and never auto-advance. */
export const PROSPECT_STAGE_RANK: Record<string, number> = {
  New: 0, 'In review': 1, Recommended: 2, 'Outreach drafted': 3, Contacted: 4, Replied: 5, Proposal: 6, Won: 7,
};
export type AutoAdvanceStage = 'Replied' | 'Proposal' | 'Won';
/** Return `target` only when it moves strictly forward along the active pipeline; never demotes or revives lost prospects. */
export function nextAutoStage(current: string, target: AutoAdvanceStage): AutoAdvanceStage | null {
  const cur = PROSPECT_STAGE_RANK[current];
  const next = PROSPECT_STAGE_RANK[target];
  if (cur === undefined || next === undefined) return null;
  return next > cur ? target : null;
}

/** Fields the dashboard may set. `status` is the stage (a project's `stage`). */
export const FIELDS: Record<BoardKind, readonly string[]> = { prospect: ['status', 'name', 'nextStep', 'nextStepDue', 'area', 'confidence', 'note', 'test'], project: ['status', 'client', 'value'] };
export type Val = string | number | boolean | null;
export type Fields = Record<string, Val>;
export const CARD_KEY = /^(prospect|project):[a-z0-9][a-z0-9-]{0,79}$/;
export const NOTE_MAX = 200;

/** One stored op: what the dashboard set (null = follow the file again) and the file's values then. */
export interface CardOp { id: number; key: string; op: 'move' | 'edit' | 'resolve'; value: Fields; base: Fields; at: number; undoneAt: number | null; title: string | null }
export interface CardInput { key: string; op: 'move' | 'edit' | 'resolve'; fields: Fields; pick: 'mine' | 'file' | null; clientId: string | null }

/** A file row's editable values. */
export function fileFields(kind: BoardKind, row: Prospect | Project): Fields {
  if (kind === 'prospect') { const p = row as Prospect; return { status: p.status, name: p.name, nextStep: p.nextStep ?? null, nextStepDue: p.nextStepDue ?? null, area: p.area, confidence: p.confidence, note: p.note, test: p.test === true }; }
  const p = row as Project;
  return { status: p.stage, client: p.client, value: p.value };
}
export const nameOf = (r: Prospect | Project) => ('name' in r ? r.name : r.title);
export const statusOf = (r: Prospect | Project) => ('name' in r ? r.status : r.stage);
export const rowOf = (s: DashboardSnapshot, key: string): { kind: BoardKind; row: Prospect | Project } | null => {
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  const row = kind === 'prospect' ? s.prospects.find((x) => x.id === id) : kind === 'project' ? s.projects.find((x) => x.id === id) : undefined;
  return row ? { kind: kind as BoardKind, row } : null;
};

function cleanField(kind: BoardKind, f: string, v: unknown): Result<Val> {
  const bad = (e: string) => ({ ok: false as const, error: e });
  if (f === 'test') return typeof v === 'boolean' ? { ok: true, value: v } : bad('test must be true or false');
  if (v === null || v === '') return f === 'status' || f === 'name' ? bad(`${f} is required`) : { ok: true, value: null };
  if (f === 'status') return typeof v === 'string' && STATUSES[kind].includes(v) && columnOf(kind, v) ? { ok: true, value: v } : bad(`status must be one of ${STATUSES[kind].join(', ')}`);
  if (f === 'nextStepDue') return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? { ok: true, value: v } : bad('nextStepDue must be a date like 2026-12-20');
  if (f === 'confidence') return typeof v === 'string' && (CONFIDENCE as readonly string[]).includes(v) ? { ok: true, value: v } : bad(`confidence must be one of ${CONFIDENCE.join(', ')}`);
  if (f === 'value') {
    const n = typeof v === 'string' && /^\s*\$?[\d,]+\s*$/.test(v) ? Number(v.replace(/[\s$,]/g, '')) : v;
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? { ok: true, value: n } : bad('value must be a whole number of dollars up to 1,000,000');
  }
  if (typeof v !== 'string' || v.length > (f === 'note' ? NOTE_MAX : f === 'name' || f === 'nextStep' ? 160 : 80) * 2) return bad(`${f} is too long`);
  return { ok: true, value: cleanText(v, f === 'note' ? NOTE_MAX : f === 'name' || f === 'nextStep' ? 160 : 80) };
}

/** Check a card op from the page. The Worker adds the base from the latest sync. */
export function parseCardInput(raw: unknown): Result<CardInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (typeof r.key !== 'string' || !CARD_KEY.test(r.key)) return { ok: false, error: 'key must be prospect: or project: plus an id' };
  if (r.clientId !== undefined && (typeof r.clientId !== 'string' || !CLIENT_ID.test(r.clientId))) return { ok: false, error: 'clientId must be 16 to 64 letters, digits, - or _' };
  const clientId = typeof r.clientId === 'string' ? r.clientId : null;
  const kind = r.key.slice(0, r.key.indexOf(':')) as BoardKind;
  if (r.op === 'resolve') return r.pick === 'mine' || r.pick === 'file' ? { ok: true, value: { key: r.key, op: 'resolve', fields: {}, pick: r.pick, clientId } } : { ok: false, error: 'pick must be mine or file' };
  if (r.op === 'move') {
    const s = cleanField(kind, 'status', r.status);
    return s.ok ? { ok: true, value: { key: r.key, op: 'move', fields: { status: s.value }, pick: null, clientId } } : s;
  }
  if (r.op !== 'edit') return { ok: false, error: 'op must be move, edit or resolve' };
  if (!r.fields || typeof r.fields !== 'object' || Array.isArray(r.fields)) return { ok: false, error: 'fields must be an object' };
  const fields: Fields = {};
  for (const [f, v] of Object.entries(r.fields as Record<string, unknown>)) {
    if (f === 'status' || !FIELDS[kind].includes(f)) return { ok: false, error: `${f} can't be edited on a ${kind}` };
    const c = cleanField(kind, f, v);
    if (!c.ok) return c;
    fields[f] = c.value;
  }
  if (!Object.keys(fields).length) return { ok: false, error: 'nothing to change' };
  return { ok: true, value: { key: r.key, op: 'edit', fields, pick: null, clientId } };
}

export interface Conflict { field: string; mine: Val; file: Val }
export interface CardState { key: string; fields: Fields; conflicts: Conflict[]; changed: string[]; ops: CardOp[] }

/** One card: the file row with the live ops merged per field (three-way, no automatic winner). */
export function cardState(kind: BoardKind, key: string, file: Fields, ops: CardOp[]): CardState {
  const live = ops.filter((o) => o.key === key && o.undoneAt === null).sort((a, b) => a.at - b.at || a.id - b.id);
  const fields: Fields = { ...file }, conflicts: Conflict[] = [], changed: string[] = [];
  for (const f of FIELDS[kind]) {
    const last = [...live].reverse().find((o) => f in o.value);
    if (!last || last.value[f] === null) continue;
    const mine = last.value[f], base = last.base[f] ?? null, now = file[f] ?? null;
    // a stage that no board column holds any more is never a silent move
    const stale = f === 'status' && !columnOf(kind, String(mine));
    if (!stale && (now === base || now === mine)) { fields[f] = mine; if (now !== mine) changed.push(f); continue; }
    if (stale) { conflicts.push({ field: f, mine, file: now }); continue; }
    fields[f] = mine;
    conflicts.push({ field: f, mine, file: now });
  }
  return { key, fields, conflicts, changed, ops: live };
}

/** What a resolve writes: "mine" keeps the dashboard values as of the current file; "file" follows the file. */
export function resolveFields(st: CardState, pick: 'mine' | 'file'): Fields {
  const out: Fields = {};
  for (const c of st.conflicts) out[c.field] = pick === 'mine' ? c.mine : null;
  return out;
}

export interface Board { snapshot: DashboardSnapshot; cards: Map<string, CardState>; conflicts: CardState[] }
/** The snapshot with every card's dashboard values merged in (statuses, edits), plus the conflicts. */
export function applyCards(s: DashboardSnapshot, ops: CardOp[]): Board {
  const cards = new Map<string, CardState>();
  const keys = new Set(ops.map((o) => o.key));
  const patch = <T extends Prospect | Project>(kind: BoardKind, xs: T[]): T[] => xs.map((x) => {
    const key = `${kind}:${x.id}`;
    if (!keys.has(key)) return x;
    const st = cardState(kind, key, fileFields(kind, x), ops);
    cards.set(key, st);
    const { status, ...rest } = st.fields;
    return { ...x, ...rest, ...(kind === 'prospect' ? { status } : { stage: status }) } as T;
  });
  const snapshot = { ...s, prospects: patch('prospect', s.prospects), projects: patch('project', s.projects) };
  return { snapshot, cards, conflicts: [...cards.values()].filter((c) => c.conflicts.length) };
}
