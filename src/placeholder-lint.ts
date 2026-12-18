// 3.3: placeholder lint. Draft text that still carries template leftovers
// ([CLIENT NAME], TBD, lorem ipsum, {name}, XXX) must not be approved as if
// it were finished. Pure, shared by the page, the Worker and the tests.
export interface PlaceholderHit { match: string; index: number }

const PATTERNS: RegExp[] = [
  /\[[^\]\n]{1,80}\](?!\()/g, // bracketed leftover: [CLIENT NAME]; markdown links [text](url) are fine
  /\{[^}\n]{1,60}\}/g, // {name}, {{company}}
  /\b(?:TBD|TODO|FIXME|XXX+|PLACEHOLDER|LOREM(?:\s+IPSUM)?)\b/gi,
];

/** Every placeholder-looking leftover in the text, in order, deduped by text. */
export function findPlaceholders(text: string | null | undefined): PlaceholderHit[] {
  if (!text) return [];
  const hits: PlaceholderHit[] = [];
  const seen = new Set<string>();
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const key = m[0].toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ match: m[0], index: m.index });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

export const hasPlaceholders = (text: string | null | undefined): boolean => findPlaceholders(text).length > 0;

/** The blocking message Marco sees, naming the leftovers. Null when clean. */
export function placeholderBlock(text: string | null | undefined, what = 'This draft'): string | null {
  const hits = findPlaceholders(text);
  if (!hits.length) return null;
  const named = hits.slice(0, 4).map((h) => h.match).join(', ');
  const more = hits.length > 4 ? ` and ${hits.length - 4} more` : '';
  return `${what} still contains placeholder text (${named}${more}). Fix it before approving.`;
}

/** Lint several fields at once (title + body + notes). */
export function placeholderBlockFields(fields: (string | null | undefined)[], what = 'This draft'): string | null {
  return placeholderBlock(fields.filter(Boolean).join('\n'), what);
}
