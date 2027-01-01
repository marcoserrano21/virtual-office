// 2.0: the detail drawer's content. Pure string builders (node tests them):
//   itemInfo(): what the drawer header shows for an item key, from the rows already loaded
//   renderBody(): the synced, sanitized text as safe HTML. Everything is escaped; only a few
//     markdown shapes (headings, lists, tables, bold, code) become tags, and only https links
//     the Worker allowed (the prospect's own site, the repo) become anchors.
import { allowedLink, REPO_LINK } from '../dashboard-sanitize';
import { statusText, type DashboardSnapshot } from '../dashboard-model';
import { badge, COMM_TONE, copyIconBtn, PROSPECT_TONE, PROJECT_TONE, esc, fmtDay, fmtTime, type TabId } from './view';
import { NOTE_TEXT_MAX, type ItemNote } from '../item-note';
import type { MessageRecord } from '../messages-model';
import { NOTE_FORMAT_GUIDANCE, PROSPECT_NOTE_SECTIONS, parseProspectNote, prospectNoteFormatWarnings, serializeProspectNote } from '../prospect-note';
import type { BoardKind } from '../board';
import { COPY } from './copy';

export interface ItemInfo {
  key: string;
  kind: string;
  title: string;
  /** the tab the item lives on, so a deep link opens over the right list. Reference files have
   *  no tab (3.0): they open over whatever tab is showing. */
  tab: TabId | null;
  /** which Work board a prospect or project belongs to */
  board?: BoardKind;
  facts: [string, string][];
  /** 3.4 polish: secondary/unrecorded fields folded under "More details". */
  extraFacts?: [string, string][];
  /** badges html (status, Test) */
  badges: string;
  note: string;
  hasBody: boolean;
  source: string | null;
}

const testB = (t: boolean) => (t ? '<span class="badge test">Test</span>' : '');
const f = (v: string | null | undefined) => v ?? 'Not recorded';

export function itemInfo(s: DashboardSnapshot | null, key: string): ItemInfo | null {
  if (!s) return null;
  const i = key.indexOf(':');
  const kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'comm') {
    const c = s.communications.find((x) => x.id === id);
    if (!c) return null;
    return { key, kind: 'Client message', title: `${c.who ?? 'Unknown'}: ${c.title}`, tab: 'messages', hasBody: c.hasBody, source: c.source,
      badges: badge(statusText(c.status), (COMM_TONE[c.status] ?? 'plain') as never) + testB(c.test),
      facts: [['Status', statusText(c.status)], ['To', f(c.who)], ['Channel', f(c.channel)], ['Updated', c.updated ? fmtDay(c.updated) : 'Not recorded'], ['By', f(c.by)], ['File', f(c.source)]],
      note: COPY.noteComm(c.status === 'Sent') };
  }
  if (kind === 'prospect') {
    const p = s.prospects.find((x) => x.id === id);
    if (!p) return null;
    const nextStepVal = p.nextStep ? `${p.nextStep}${p.nextStepDue ? ` (due ${fmtDay(p.nextStepDue)})` : ''}` : null;
    // Marco Dec 24: no Times now / Working overlap / Async handoff, no "Not recorded" rows,
    // and country/timezone only when it changes a decision (non-US or outside Eastern).
    const tzMatters = (p.country && !/^(united states|usa|us)$/i.test(p.country.trim()))
      || (p.timezone && p.timezone !== 'America/New_York');
    const coreCandidates: [string, string | null | undefined][] = [
      ['Area', p.area],
      ['Contact', p.contact],
      ['Website', p.website],
      ['Next step', nextStepVal],
      ['Confidence', p.confidence],
      ['Note', p.note],
      ...(tzMatters ? [['Country / timezone', [p.country, p.timezone, p.currency !== 'USD' ? p.currency : null].filter(Boolean).join(' \u00b7 ')] as [string, string]] : []),
    ];
    const facts: [string, string][] = coreCandidates.filter(([, v]) => !!v && !/^(none|null|undefined|—|-)$/i.test(v.trim())) as [string, string][];
    const extraFacts: [string, string][] = ([
      ['Found', p.found ? fmtDay(p.found) : null],
      ['By', p.by],
      ['File', p.source],
    ] as [string, string | null | undefined][]).filter(([, v]) => !!v) as [string, string][];
    return { key, kind: 'Prospect', title: p.name, tab: 'work', board: 'prospect', hasBody: p.hasBody, source: p.source,
      badges: `<span title="Stage: where this prospect sits in your pipeline">${badge(p.status, (PROSPECT_TONE[p.status] ?? 'plain') as never)}</span>` + testB(p.test),
      facts,
      extraFacts,
      note: p.source === 'Added in dashboard' ? 'Added by you in the dashboard. It stays through every sync.' : COPY.noteProspect };
  }
  if (kind === 'project') {
    const p = s.projects.find((x) => x.id === id);
    if (!p) return null;
    return { key, kind: 'Project or proposal', title: p.title, tab: 'work', board: 'project', hasBody: p.hasBody, source: p.source,
      badges: badge(p.stage, (PROJECT_TONE[p.stage] ?? 'plain') as never) + testB(p.test),
      facts: [['Stage', p.stage], ['Client', f(p.client)], ['Value', p.value === null ? 'Unknown' : `$${p.value.toLocaleString('en-US')}`], ['Updated', p.updated ? fmtDay(p.updated) : 'Not recorded'], ['File', f(p.source)]],
      note: COPY.noteProject };
  }
  if (kind === 'scorecard') {
    const c = s.scorecards.find((x) => x.week === id);
    if (!c) return null;
    const h = c.hours;
    return { key, kind: 'Weekly scorecard', title: `Week of ${fmtDay(c.week)}`, tab: 'scorecards', hasBody: c.hasBody, source: c.source, badges: '',
      facts: [['Revenue collected', c.funnel.revenue.total === null ? 'Unknown' : `$${c.funnel.revenue.total.toLocaleString('en-US')}`], ['Hours', h.used === null ? 'Not recorded' : `${h.used} used`], ['Blocker', f(c.blocker)], ['Your next step', f(c.next)], ['File', f(c.source)]],
      note: COPY.noteScorecard };
  }
  if (kind === 'file') {
    const x = (s.shelf ?? []).find((y) => y.id === id);
    if (!x) return null;
    return { key, kind: x.group, title: x.title, tab: null, hasBody: x.hasBody, source: x.source, badges: testB(x.test),
      facts: [['File', f(x.source)], ['Updated', x.updated ? fmtDay(x.updated) : 'Not recorded']], note: COPY.noteFile };
  }
  return null;
}

/** Inline markdown: allowed links, **bold**, `code`. Everything else escaped. */
function inline(raw: string, links: string[]): string {
  const re = /\[([^\]\n]{1,200})\]\((https:\/\/[^)\s]+)\)|(https:\/\/[^\s<>()"'`\]]+)|\*\*([^*\n]{1,300})\*\*|__([^_\n]{1,300})__|\*([^\*\n]{1,200})\*|`([^`\n]{1,300})`/g;
  let out = '', last = 0, m: RegExpExecArray | null;
  const allow = [...links, REPO_LINK];
  while ((m = re.exec(raw))) {
    out += esc(raw.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[2] || m[3]) {
      const url = (m[2] ?? m[3]).replace(/[.,;:!?]+$/, '');
      const trail = m[3] ? m[3].slice(url.length) : '';
      const ok = allowedLink(url, allow);
      const text = m[1] ?? url;
      out += ok ? `<a href="${esc(ok)}" target="_blank" rel="noopener noreferrer nofollow">${esc(text)}<span class="sr-only"> (opens a new tab)</span></a>${esc(trail)}` : `${esc(text)}${m[1] ? ` (${esc(url)})` : ''}${esc(trail)}`;
    } else if (m[4] || m[5]) out += `<strong>${esc(m[4] ?? m[5])}</strong>`;
    else if (m[6]) out += `<em>${esc(m[6])}</em>`;
    else out += `<code>${esc(m[7])}</code>`;
  }
  return out + esc(raw.slice(last));
}

/** CEO scan: a leading "Label:" becomes bold so the eye lands on the key first.
 *  Display only; stored text untouched. Skips times/URLs (label has no digits-only start). */
export function boldLeadLabel(raw: string, links: string[] = []): string {
  const m = /^([A-Z][A-Za-z][A-Za-z /&'()-]{1,38}):\s+(.+)$/.exec(raw.trim());
  if (!m || /^(https?|note)$/i.test(m[1])) return inline(raw, links);
  return `<strong>${esc(m[1])}:</strong> ${inline(m[2], links)}`;
}

/** Sanitized text to safe HTML. Headings start at h3 (the drawer title is the h2). */
export function renderBody(text: string, links: string[] = []): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; start: number; items: { text: string; level: number; check?: boolean }[] } | null = null;
  let table: string[][] | null = null;
  const flush = () => {
    if (para.length) { out.push(`<p>${para.map((l) => inline(l, links)).join('<br>')}</p>`); para = []; }
    if (list) {
      const tag = list.ordered ? 'ol' : 'ul';
      const startAttr = list.ordered && list.start !== 1 ? ` start="${list.start}"` : '';
      const items = list.items.map((i) => `<li${i.level ? ` class="md-nest-${Math.min(i.level, 3)}"` : ''}>${i.check === undefined ? '' : `<input type="checkbox" disabled${i.check ? ' checked' : ''} aria-label="${i.check ? 'Done' : 'To do'}"> `}${boldLeadLabel(i.text, links)}</li>`).join('');
      out.push(`<${tag} class="md-list"${startAttr}>${items}</${tag}>`); list = null;
    }
    if (table) {
      const [head, ...rows] = table;
      out.push(`<div class="md-table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c, links)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, links)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      table = null;
    }
  };
  for (const l of lines) {
    const t = l.trim();
    let m: RegExpExecArray | null;
    if (!t) { flush(); continue; }
    if ((m = /^(#{1,6})\s+(.+)$/.exec(t))) { flush(); const lvl = Math.min(6, m[1].length + 2); out.push(`<h${lvl}>${inline(m[2], links)}</h${lvl}>`); continue; }
    if (/^\|.*\|$/.test(t)) {
      if (list || para.length) flush();
      if (/^\|[\s:|-]+\|$/.test(t)) continue;
      (table ??= []).push(t.slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    if (table) flush();
    if ((m = /^(\s*)(?:[-*+\u2022\u2013]|(\d+)[.)])\s+(.+)$/.exec(l))) {
      if (para.length) flush();
      const ordered = !!m[2];
      if (list && list.ordered !== ordered) flush();
      const level = Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
      let text = m[3].trim();
      let check: boolean | undefined;
      const cm = /^\[([ xX])\]\s+(.+)$/.exec(text);
      if (cm) { check = cm[1].toLowerCase() === 'x'; text = cm[2]; }
      (list ??= { ordered, start: ordered ? parseInt(m[2], 10) : 1, items: [] }).items.push({ text, level, check });
      continue;
    }
    // Continuation line indented under a list item joins that item, never breaks the list.
    if (list && /^\s{2,}\S/.test(l) && list.items.length) {
      list.items[list.items.length - 1].text += ` ${t}`;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); out.push('<hr>'); continue; }
    if (list) flush();
    para.push(t.replace(/^>\s?/, ''));
  }
  flush();
  return out.join('\n');
}

const FACT_TITLES: Record<string, string> = {
  Stage: 'Where this prospect or project sits in your pipeline',
  Confidence: 'How strong a fit this prospect looks based on the brief (low to high)',
};
/** Marco Dec 24: a Note over 7 words collapses behind Read more / Read less. */
export function noteFactHtml(v: string): string {
  const words = v.trim().split(/\s+/);
  if (words.length <= 7) return esc(v);
  const head = words.slice(0, 7).join(' ');
  return `<span class="note-clamp" data-note-clamp><span data-note-short>${esc(head)}\u2026</span><span data-note-full hidden>${esc(v)}</span> <button type="button" class="linkish note-more" data-note-more aria-expanded="false">Read more</button></span>`;
}
const factsDl = (rows: [string, string][]) =>
  `<dl class="facts">${rows.map(([k, v]) => `<dt${FACT_TITLES[k] ? ` title="${esc(FACT_TITLES[k])}"` : ''}>${esc(k)}</dt><dd>${k === 'Note' ? noteFactHtml(v) : esc(v)}</dd>`).join('')}</dl>`;

/** The drawer's facts and note. */
export function infoHtml(info: ItemInfo): string {
  const main = info.facts.length ? factsDl(info.facts) : '';
  const extra = info.extraFacts?.length
    ? `<details class="drawer-fold more-fold"><summary><span class="more-lbl">More details</span><span class="less-lbl">Less details</span></summary><div class="drawer-fold-body">${factsDl(info.extraFacts)}</div></details>`
    : '';
  return `<div class="drawer-badges">${info.badges}</div><section class="drawer-sect" aria-label="Overview"><h3 class="drawer-sect-h">Overview</h3>${main}${extra}</section>${info.kind === 'Client message' ? `<p class="note">${esc(info.note)}</p>` : ''}`;
}

/**
 * 3.4: dedupe synced text in the prospect drawer so the prospect's Note / Why line
 * is never repeated verbatim twice (either duplicating the Note fact or repeating a
 * line inside the synced text itself). Preserves headings, tables and distinct details.
 */
const normDedupe = (s: string) => s
  .replace(/^[-*+]\s+/, '')
  .replace(/^\*{0,2}(?:why(?:\s+them|\s+this\s+one|\s+it\s+fits)?|note|summary)\s*:?\*{0,2}\s*/i, '')
  .replace(/[*`]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

export function dedupeSyncedText(text: string, note?: string | (string | null | undefined)[] | null): string {
  const list = Array.isArray(note) ? note : note ? [note] : [];
  const noteKeys = new Set(list.map((s) => (s ? normDedupe(s) : '')).filter((k) => k.length >= 12));
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of text.split('\n')) {
    const t = raw.trim();
    if (!t) { kept.push(''); continue; }
    if (/^#{1,6}\s/.test(t) || /^\|.*\|$/.test(t) || /^(-{3,}|\*{3,})$/.test(t)) {
      kept.push(raw);
      continue;
    }
    const k = normDedupe(t);
    if (k.length >= 12) {
      if (noteKeys.has(k)) continue;
      if (seen.has(k)) continue;
      seen.add(k);
    }
    kept.push(raw);
  }
  // Drop any "## Why ..." / "## Note" heading left with no body lines after deduplication.
  const out: string[] = [];
  for (let i = 0; i < kept.length; i++) {
    const t = kept[i].trim();
    if (/^#{1,6}\s+(?:why\b|note\b|summary\b)/i.test(t)) {
      let j = i + 1;
      while (j < kept.length && !kept[j].trim()) j++;
      if (j >= kept.length || /^#{1,6}\s/.test(kept[j].trim())) continue;
    }
    out.push(kept[i]);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function noBodyHtml(info: ItemInfo | null): string {
  return `<div class="empty"><p class="empty-title">${esc(COPY.noTextTitle)}</p><p>${esc(info?.source ? COPY.noTextFrom(info.source) : COPY.noTextFile)}</p></div>`;
}


/** Presentable note text: structured markdown stays structured; a long unstructured
 *  paragraph is shown as short bullet lines (display only, stored text untouched). */
export function renderNoteText(text: string): string {
  const t = text.trim();
  if (!t) return '';
  if (/^#{1,6}\s/m.test(t) || /^\s*(?:[-*+\u2022\u2013]|\d+[.)])\s/m.test(t) || /^\|.*\|$/m.test(t)) return renderBody(t, []);
  const paras = t.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  return paras.map((para) => {
    const lines = para.split('\n').map((x) => x.trim()).filter(Boolean);
    // Label: value lines read as a scannable list with bold keys.
    if (lines.length >= 2 && lines.filter((x) => /^[A-Z][A-Za-z][A-Za-z /&'()-]{1,38}:\s+\S/.test(x)).length >= Math.ceil(lines.length / 2)) {
      return `<ul class="md-list note-lines">${lines.map((x) => `<li>${boldLeadLabel(x, [])}</li>`).join('')}</ul>`;
    }
    const flat = lines.join(' ');
    if (flat.length <= 220) return `<p>${boldLeadLabel(flat, [])}</p>`;
    const sentences = flat.match(/[^.!?]+[.!?]+["')\]]*\s*/g)?.map((x) => x.trim()).filter(Boolean) ?? [flat];
    if (sentences.length < 3) return `<p>${boldLeadLabel(flat, [])}</p>`;
    return `<ul class="md-list note-lines">${sentences.map((x) => `<li>${boldLeadLabel(x, [])}</li>`).join('')}</ul>`;
  }).join('');
}

export const HISTORY_PAGE_SIZE = 5;
export interface HistoryRow { label: string; at: number }
export function paginateHistory(rows: readonly HistoryRow[], page = 0, pageSize = HISTORY_PAGE_SIZE) {
  const sorted = [...rows].sort((a, b) => b.at - a.at);
  const total = sorted.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const cur = Math.min(Math.max(0, Math.floor(page) || 0), pages - 1);
  const slice = sorted.slice(cur * pageSize, cur * pageSize + pageSize);
  return { rows: slice, page: cur, pages, total, from: total ? cur * pageSize + 1 : 0, to: cur * pageSize + slice.length };
}

/** Prospect history with pagination: 5 per page, newest first, prev/next + count. */
export function prospectHistoryHtml(key: string, rows: readonly HistoryRow[], page = 0): string {
  if (!rows.length) return '';
  const pg = paginateHistory(rows, page);
  const items = pg.rows.map((o) => `<li class="tap-row"><span class="tap-what">${esc(o.label)}<span class="tap-when">${esc(fmtTime(o.at))}</span></span></li>`).join('');
  const pager = pg.pages > 1 ? `<nav class="pager" aria-label="Prospect history pages">
<button type="button" class="btn btn-sm" data-history-page="${pg.page - 1}" data-history-key="${esc(key)}"${pg.page === 0 ? ' disabled aria-disabled="true"' : ''}>Previous</button>
<span class="pager-count" aria-live="polite">${pg.from}\u2013${pg.to} of ${pg.total} \u00b7 Page ${pg.page + 1} of ${pg.pages}</span>
<button type="button" class="btn btn-sm" data-history-page="${pg.page + 1}" data-history-key="${esc(key)}"${pg.page >= pg.pages - 1 ? ' disabled aria-disabled="true"' : ''}>Next</button>
</nav>` : `<p class="pager-count">${pg.total} ${pg.total === 1 ? 'change' : 'changes'}</p>`;
  return `<section class="marco-note prospect-history" data-history-root="${esc(key)}" aria-label="Prospect history"><div class="row-btns act-row"><strong>Prospect history</strong><span class="spacer"></span><span class="note">${pg.total} ${pg.total === 1 ? 'change' : 'changes'}</span></div><ul class="tap-list">${items}</ul>${pager}</section>`;
}

/** Structured prospect notes (read/edit). Guidance placeholders only; never saved or sent.
 *  Read view shows filled sections only, flat with breathing space, never a wall of boxes. */
export function prospectNoteHtml(
  key: string,
  note?: ItemNote | null,
  editing = false,
  prefill?: Partial<Record<'context' | 'followup', string>> | null,
): string {
  const parsed = parseProspectNote(note?.text);
  if (editing) {
    const prefilled: Record<string, string> = {};
    if (prefill?.context && !parsed.context.trim()) prefilled.context = prefill.context;
    if (prefill?.followup && !parsed.followup.trim()) prefilled.followup = prefill.followup;
    const hasPrefill = Boolean(prefilled.context || prefilled.followup);
    const merged = hasPrefill ? { ...parsed, ...prefilled } : parsed;
    const count = (serializeProspectNote(merged) ?? '').length;
    const legacyField = parsed.legacy
      ? `<label class="field"><span>Existing note <span class="hint">preserved from earlier note</span></span><textarea name="legacy" rows="3">${esc(parsed.legacy)}</textarea></label>`
      : '';
    const prefillBanner = hasPrefill
      ? '<p class="autofill-banner"><span class="autofill-mark">Auto-filled</span><span>Pre-filled empty sections from verified prospect record (save to keep, edit optional).</span></p>'
      : '';
    const fields = PROSPECT_NOTE_SECTIONS.map((s) =>
      `<label class="field"><span>${esc(s.label)} <span class="hint">${esc(s.hint)}</span></span><textarea name="${s.key}" rows="${s.key === 'script' ? 5 : s.key === 'evidence' ? 4 : s.key === 'summary' ? 3 : 2}" placeholder="${esc(s.placeholder)}">${esc(prefilled[s.key] ?? parsed[s.key])}</textarea></label>`).join('');
    const warnings = prospectNoteFormatWarnings(merged);
    return `<section class="marco-note prospect-notes" data-pnote-root="${esc(key)}"><form class="pnote-form" data-pnote-form="${esc(key)}" novalidate>
<div class="row-btns act-row"><strong>Edit prospect notes</strong></div>
<p class="note">${esc(NOTE_FORMAT_GUIDANCE)}</p>
<div class="pnote-warnings" data-pnote-warnings role="status">${warnings.length ? `<p class="pnote-warn-h">Format check</p><ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>
<p class="note">Emails, phones and secret lines are stripped.</p>
${prefillBanner}${legacyField}${fields}
<p class="note" data-pnote-count>${count} / ${NOTE_TEXT_MAX} characters</p>
<p class="form-err" data-pnote-err role="alert"></p>
<div class="row-btns act-row"><button type="submit" class="btn btn-sm btn-primary">Save notes</button>${copyIconBtn('data-copy-script-form', 'Copy script', parsed.script ? '' : ' disabled aria-disabled="true"')}${note ? '<button type="button" class="btn btn-sm btn-quiet" data-pnote-clear>Clear notes</button>' : ''}<button type="button" class="btn btn-sm" data-pnote-cancel>Cancel</button></div>
</form></section>`;
  }
  const legacyBlock = parsed.legacy
    ? `<div class="pnote-sect"><h4 class="pnote-h">Earlier note</h4><div class="md">${renderNoteText(parsed.legacy)}</div></div>`
    : '';
  const blocks = PROSPECT_NOTE_SECTIONS.filter((s) => parsed[s.key].trim()).map((s) => {
    const val = parsed[s.key];
    if (s.key === 'script') {
      return `<div class="pnote-sect"><div class="pnote-sect-head"><h4 class="pnote-h">${esc(s.label)}</h4>${copyIconBtn(`data-copy-script="${esc(key)}"`, 'Copy script')}</div><div class="pnote-script">${esc(val)}</div></div>`;
    }
    return `<div class="pnote-sect${s.key === 'summary' ? ' is-summary' : ''}"><h4 class="pnote-h">${esc(s.label)}</h4><div class="md">${renderNoteText(val)}</div></div>`;
  }).join('');
  const emptyLine = !legacyBlock && !blocks
    ? `<p class="pnote-guide">No notes yet. ${esc(NOTE_FORMAT_GUIDANCE)}</p>`
    : '';
  return `<section class="marco-note prospect-notes" data-pnote-root="${esc(key)}">
<div class="row-btns act-row"><strong>Prospect notes</strong><span class="spacer"></span>${note ? `<span class="note">Updated ${esc(fmtTime(note.updatedAt))}</span>` : ''}<button type="button" class="btn btn-sm" data-pnote-edit="${esc(key)}">Edit notes</button></div>
${emptyLine}${legacyBlock}${blocks}
</section>`;
}

/** 3.4.18: the client's full message thread inside their modal, oldest first like a chat.
 *  Display only: records keep living in Messages; nothing is moved or rewritten. */
export function messageThreadHtml(records: readonly MessageRecord[]): string {
  if (!records.length) {
    return `<section class="marco-note drawer-sect" aria-label="Message thread"><h3 class="drawer-sect-h">Message thread</h3><p class="note">No messages logged.</p></section>`;
  }
  const items = [...records].sort((a, b) => a.timestamp - b.timestamp).map((r) => `<li class="tap-row thread-row">
    <span class="tap-what"><strong>${esc(r.title)}</strong> ${badge(r.statusLabel, r.tone as never)}
    <span class="tap-when">${esc([r.channel, fmtTime(r.timestamp), r.outcome ? `Outcome: ${r.outcome}` : '', r.replyDue ? `Follow-up ${fmtDay(r.replyDue)}` : ''].filter(Boolean).join(' \u00b7 '))}</span>
    ${r.copy ? `<details class="drawer-fold thread-copy"><summary>Message copy</summary><div class="drawer-fold-body"><blockquote class="msg-copy">${esc(r.copy)}</blockquote></div></details>` : ''}
    </span></li>`).join('');
  return `<section class="marco-note drawer-sect" aria-label="Message thread"><h3 class="drawer-sect-h">Message thread (${records.length})</h3><ol class="tap-list thread-list">${items}</ol></section>`;
}
