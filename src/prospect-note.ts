// 3.4.3: Structured prospect notes stored inside the existing item_note text column.
// Additive and backward compatible: any existing unstructured note text is preserved
// under `legacy` and round-trips untouched. Placeholders are guidance only and are
// never saved into notes or returned as copyable script text.
// Pure, zero DOM, shared by the dashboard page and Node unit tests.

export const PROSPECT_NOTE_SECTIONS = [
  { key: 'context', label: 'Context', placeholder: 'Who they are, location, channel, and why they are on your radar.' },
  { key: 'evidence', label: 'Evidence', placeholder: 'Observed facts from their site or brief only—never guesses.' },
  { key: 'offer', label: 'Offer', placeholder: 'Which sprint or concrete outcome fits their real problem.' },
  { key: 'script', label: 'Exact send script', placeholder: 'Ready-to-send message text you will copy and send yourself.' },
  { key: 'followup', label: 'Follow-up', placeholder: 'When and how to follow up if there is no reply.' },
  { key: 'objections', label: 'Objections', placeholder: 'Likely pushback and plain, honest answers.' },
  { key: 'success', label: 'Success check', placeholder: 'What counts as a real yes or next step.' },
] as const;

export type ProspectNoteField = (typeof PROSPECT_NOTE_SECTIONS)[number]['key'];

export interface StructuredProspectNote {
  /** Any pre-existing unstructured text before the first recognized heading. */
  legacy: string;
  context: string;
  evidence: string;
  offer: string;
  script: string;
  followup: string;
  objections: string;
  success: string;
}

const emptyNote = (): StructuredProspectNote => ({
  legacy: '', context: '', evidence: '', offer: '', script: '', followup: '', objections: '', success: '',
});

const normHeading = (h: string): string =>
  h.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

const HEADING_MAP: Record<string, ProspectNoteField> = {
  context: 'context',
  evidence: 'evidence',
  offer: 'offer',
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
