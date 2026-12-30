// 3.4.3: Structured prospect notes stored inside the existing item_note text column.
// Additive and backward compatible: any existing unstructured note text is preserved
// under `legacy` and round-trips untouched. Placeholders are guidance only and are
// never saved into notes or returned as copyable script text.
// Pure, zero DOM, shared by the dashboard page and Node unit tests.

export const PROSPECT_NOTE_SECTIONS = [
  { key: 'summary', label: 'Summary', hint: 'Two or three short lines. Who, what hurts, why now.', placeholder: 'Independent bakery in Orlando. Online ordering is phone-only. Owner wants fewer missed orders.' },
  { key: 'context', label: 'Context', hint: 'Who they are and how we found them.', placeholder: 'Family-run bakery, one location. Found through Google Maps, checked Dec 30, 2026.' },
  { key: 'evidence', label: 'Evidence', hint: 'One observed fact per line. No guesses.', placeholder: '- Website lists phone orders only.\n- Menu page has no order button.\n- 4.8 stars, 212 reviews (Google, Dec 30, 2026).' },
  { key: 'offer', label: 'Offer', hint: 'The smallest paid step that fits the leak.', placeholder: 'Discovery, $400 founding. Preview plus plan in 7 days.' },
  { key: 'nextstep', label: 'Next step', hint: 'One action, one owner, one date.', placeholder: 'Marco sends the intro email by Jan 2, 2027. Iggy drafts it first.' },
  { key: 'dates', label: 'Dates', hint: 'Key dates only, newest first.', placeholder: '- Dec 30, 2026: site checked.\n- Jan 2, 2027: intro due.' },
  { key: 'source', label: 'Source', hint: 'Where each fact came from, with the date checked.', placeholder: 'Website and Google listing, checked Dec 30, 2026.' },
  { key: 'script', label: 'Exact send script', hint: 'Ready to copy. Nothing extra.', placeholder: 'Hi Alex,\n\nI saw orders are phone-only on your site.\nWould a quick 15-minute call next week help?' },
  { key: 'followup', label: 'Follow-up', hint: 'When, how, and what changes if they reply.', placeholder: 'If no reply in 3 business days, one short bump. Then stop.' },
  { key: 'objections', label: 'Objections', hint: 'Likely pushback, plain honest answer.', placeholder: 'Too busy: the preview is built for review, no meetings needed first.' },
  { key: 'success', label: 'Success check', hint: 'What a real yes looks like.', placeholder: 'Booked 15-minute call, or a clear yes or no.' },
] as const;

export type ProspectNoteField = (typeof PROSPECT_NOTE_SECTIONS)[number]['key'];

export interface StructuredProspectNote {
  /** Any pre-existing unstructured text before the first recognized heading. */
  legacy: string;
  summary: string;
  context: string;
  evidence: string;
  offer: string;
  nextstep: string;
  dates: string;
  source: string;
  script: string;
  followup: string;
  objections: string;
  success: string;
}

const emptyNote = (): StructuredProspectNote => ({
  legacy: '', summary: '', context: '', evidence: '', offer: '', nextstep: '', dates: '', source: '', script: '', followup: '', objections: '', success: '',
});

const normHeading = (h: string): string =>
  h.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

const HEADING_MAP: Record<string, ProspectNoteField> = {
  summary: 'summary',
  overview: 'summary',
  context: 'context',
  evidence: 'evidence',
  offer: 'offer',
  'next step': 'nextstep',
  'next action': 'nextstep',
  dates: 'dates',
  date: 'dates',
  'key dates': 'dates',
  source: 'source',
  sources: 'source',
  'exact send script': 'script',
  'follow up': 'followup',
  followup: 'followup',
  objections: 'objections',
  'success check': 'success',
};

const HEADING_RE = /^#{1,6}\s+(.+?)\s*:?\s*$/;

/** Parse stored note text into legacy text + the 7 structured sections. Never returns placeholders. */
export function parseProspectNote(raw: string | null | undefined): StructuredProspectNote {
  const out = emptyNote();
  if (!raw || typeof raw !== 'string') return out;
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  let target: 'legacy' | ProspectNoteField = 'legacy';
  let buf: string[] = [];

  const flush = () => {
    const val = buf.join('\n').trim();
    buf = [];
    if (!val) return;
    out[target] = out[target] ? `${out[target]}\n\n${val}` : val;
  };

  for (const line of lines) {
    const m = HEADING_RE.exec(line.trim());
    if (m) {
      const mapped = HEADING_MAP[normHeading(m[1])];
      if (mapped) {
        flush();
        target = mapped;
        continue;
      }
    }
    buf.push(line);
  }
  flush();
  return out;
}

/** Serialize structured fields back to plain markdown text for item_note. Returns null when empty. */
export function serializeProspectNote(note: Partial<StructuredProspectNote>): string | null {
  const parts: string[] = [];
  const legacy = (note.legacy ?? '').replace(/\r\n?/g, '\n').trim();
  if (legacy) parts.push(legacy);
  for (const s of PROSPECT_NOTE_SECTIONS) {
    const val = (note[s.key] ?? '').replace(/\r\n?/g, '\n').trim();
    if (val) parts.push(`## ${s.label}\n${val}`);
  }
  return parts.length ? parts.join('\n\n') : null;
}

/** Return only the saved Exact send script text (empty string if absent; never placeholders). */
export const extractSendScript = (raw: string | null | undefined): string =>
  parseProspectNote(raw).script;

/** True if any legacy text or structured section contains saved content. */
export const hasProspectNoteContent = (note: StructuredProspectNote): boolean =>
  Boolean(note.legacy || PROSPECT_NOTE_SECTIONS.some((s) => Boolean(note[s.key])));

/** Professional note format (Marco, Dec 30, 2026): short sections, one fact per
 *  line, dates and sources stated. Guidance for whoever inputs details next. */
export const NOTE_FORMAT_GUIDANCE =
  'Write it like a brief: Summary first, one fact per line under Evidence, one Next step with a date, and a Source. Short lines beat a wall of text.';

export function prospectNoteTemplate(): string {
  return PROSPECT_NOTE_SECTIONS
    .map((s) => `## ${s.label}\n${s.placeholder}`)
    .join('\n\n');
}

/** Soft format warnings for the edit form. Never blocks saving, never edits text. */
export function prospectNoteFormatWarnings(note: Partial<StructuredProspectNote>): string[] {
  const warnings: string[] = [];
  const filled = PROSPECT_NOTE_SECTIONS.filter((s) => (note[s.key] ?? '').trim());
  const hasContent = filled.length > 0 || Boolean((note.legacy ?? '').trim());
  if (!hasContent) return warnings;
  if (!(note.summary ?? '').trim()) warnings.push('Add a Summary: two or three short lines at the top.');
  if (!(note.nextstep ?? '').trim() && !(note.followup ?? '').trim()) warnings.push('Add a Next step with an owner and a date.');
  if (!(note.source ?? '').trim()) warnings.push('Add a Source so facts can be re-checked later.');
  const wall = (label: string, v: string | undefined) => {
    const t = (v ?? '').trim();
    if (t.length > 500 && t.split('\n').filter((l) => l.trim()).length < 3) {
      warnings.push(`${label} reads as a wall of text. Break it into short lines, one fact per line.`);
    }
  };
  wall('Existing note', note.legacy);
  for (const s of PROSPECT_NOTE_SECTIONS) wall(s.label, note[s.key]);
  return warnings;
}
