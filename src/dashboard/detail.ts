// 2.0: the detail drawer's content. Pure string builders (node tests them):
//   itemInfo(): what the drawer header shows for an item key, from the rows already loaded
//   renderBody(): the synced, sanitized text as safe HTML. Everything is escaped; only a few
//     markdown shapes (headings, lists, tables, bold, code) become tags, and only https links
//     the Worker allowed (the prospect's own site, the repo) become anchors.
import { allowedLink, REPO_LINK } from '../dashboard-sanitize';
import { statusText, type DashboardSnapshot } from '../dashboard-model';
import { badge, COMM_TONE, esc, fmtDay, type TabId } from './view';

export interface ItemInfo {
  key: string;
  kind: string;
  title: string;
  /** the tab the item lives on, so a deep link opens over the right list */
  tab: TabId;
  facts: [string, string][];
  /** badges html (status, Test) */
  badges: string;
  note: string;
  hasBody: boolean;
  source: string | null;
}

const PROSPECT_TONE: Record<string, string> = { New: 'plain', 'In review': 'info', Recommended: 'ok', 'Outreach drafted': 'warn', Contacted: 'info', 'Not a fit': 'plain', Dropped: 'plain' };
const PROJECT_TONE: Record<string, string> = { Scoping: 'plain', Proposal: 'warn', 'Proposal sent': 'info', Active: 'ok', Delivered: 'ok', Paused: 'plain', Closed: 'plain' };
const testB = (t: boolean) => (t ? '<span class="badge test">Test</span>' : '');
const f = (v: string | null | undefined) => v ?? 'Not recorded';

export function itemInfo(s: DashboardSnapshot | null, key: string): ItemInfo | null {
  if (!s) return null;
  const i = key.indexOf(':');
  const kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'comm') {
    const c = s.communications.find((x) => x.id === id);
    if (!c) return null;
    return { key, kind: 'Client message', title: `${c.who ?? 'Unknown'}: ${c.title}`, tab: 'communications', hasBody: c.hasBody, source: c.source,
      badges: badge(statusText(c.status), (COMM_TONE[c.status] ?? 'plain') as never) + testB(c.test),
      facts: [['Status', statusText(c.status)], ['To', f(c.who)], ['Channel', f(c.channel)], ['Updated', c.updated ? fmtDay(c.updated) : 'Not recorded'], ['By', f(c.by)], ['File', f(c.source)]],
      note: c.status === 'Sent' ? 'Marked Sent in the file. Chat history isn\u2019t synced, only the file.' : 'This is the file the bot wrote. It has not been sent unless you sent it. Chat history isn\u2019t synced.' };
  }
  if (kind === 'prospect') {
    const p = s.prospects.find((x) => x.id === id);
    if (!p) return null;
    return { key, kind: 'Prospect', title: p.name, tab: 'prospects', hasBody: p.hasBody, source: p.source,
      badges: badge(p.status, (PROSPECT_TONE[p.status] ?? 'plain') as never) + testB(p.test),
      facts: [['Stage', p.status], ['Area', f(p.area)], ['Found', p.found ? fmtDay(p.found) : 'Not recorded'], ['By', f(p.by)], ['Confidence', f(p.confidence)], ['Note', f(p.note)], ['File', f(p.source)]],
      note: 'From the prospect brief. Chat history isn\u2019t synced.' };
  }
  if (kind === 'project') {
    const p = s.projects.find((x) => x.id === id);
    if (!p) return null;
    return { key, kind: 'Project or proposal', title: p.title, tab: 'projects', hasBody: p.hasBody, source: p.source,
      badges: badge(p.stage, (PROJECT_TONE[p.stage] ?? 'plain') as never) + testB(p.test),
      facts: [['Stage', p.stage], ['Client', f(p.client)], ['Value', p.value === null ? 'Unknown' : `$${p.value.toLocaleString('en-US')}`], ['Updated', p.updated ? fmtDay(p.updated) : 'Not recorded'], ['File', f(p.source)]],
      note: 'Scope, proposal and pricing files for this project, as the bots wrote them. No invoice is implied.' };
  }
  if (kind === 'scorecard') {
    const c = s.scorecards.find((x) => x.week === id);
    if (!c) return null;
    const h = c.hours;
    return { key, kind: 'Weekly scorecard', title: `Week of ${fmtDay(c.week)}`, tab: 'scorecards', hasBody: c.hasBody, source: c.source, badges: '',
      facts: [['Revenue collected', c.funnel.revenue.total === null ? 'Unknown' : `$${c.funnel.revenue.total.toLocaleString('en-US')}`], ['Hours', h.used === null ? 'Not recorded' : `${h.used} used`], ['Blocker', f(c.blocker)], ['Next action', f(c.next)], ['File', f(c.source)]],
      note: 'The Monday scorecard as written. Unknown stays unknown.' };
  }
  if (kind === 'file') {
    const x = (s.shelf ?? []).find((y) => y.id === id);
    if (!x) return null;
    return { key, kind: x.group, title: x.title, tab: 'shelf', hasBody: x.hasBody, source: x.source, badges: testB(x.test),
      facts: [['File', f(x.source)], ['Updated', x.updated ? fmtDay(x.updated) : 'Not recorded']], note: 'Read only. Synced from the box.' };
  }
  return null;
}

/** Inline markdown: allowed links, **bold**, `code`. Everything else escaped. */
function inline(raw: string, links: string[]): string {
  const re = /\[([^\]\n]{1,200})\]\((https:\/\/[^)\s]+)\)|(https:\/\/[^\s<>()"'`\]]+)|\*\*([^*\n]{1,300})\*\*|`([^`\n]{1,300})`/g;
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
    } else if (m[4]) out += `<strong>${esc(m[4])}</strong>`;
    else out += `<code>${esc(m[5])}</code>`;
  }
  return out + esc(raw.slice(last));
}

/** Sanitized text to safe HTML. Headings start at h3 (the drawer title is the h2). */
export function renderBody(text: string, links: string[] = []): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let table: string[][] | null = null;
  const flush = () => {
    if (para.length) { out.push(`<p>${para.map((l) => inline(l, links)).join('<br>')}</p>`); para = []; }
    if (list) { out.push(`<${list.ordered ? 'ol' : 'ul'}>${list.items.map((i) => `<li>${inline(i, links)}</li>`).join('')}</${list.ordered ? 'ol' : 'ul'}>`); list = null; }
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
    if ((m = /^(?:[-*+]|(\d+)[.)])\s+(.+)$/.exec(t))) {
      if (para.length) flush();
      const ordered = !!m[1];
      if (list && list.ordered !== ordered) flush();
      (list ??= { ordered, items: [] }).items.push(m[2]);
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); out.push('<hr>'); continue; }
    if (list) flush();
    para.push(t.replace(/^>\s?/, ''));
  }
  flush();
  return out.join('\n');
}

/** The drawer's facts and note. */
export function infoHtml(info: ItemInfo): string {
  return `<div class="drawer-badges">${info.badges}</div><dl class="facts">${info.facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><p class="note">${esc(info.note)}</p>`;
}

export function noBodyHtml(info: ItemInfo | null): string {
  return `<div class="empty"><p class="empty-title">No text was synced for this item</p><p>${info?.source ? `The row came from ${esc(info.source)}, but its text did not make it into the last sync.` : 'There is no file behind this row yet.'} Nothing is made up to fill the gap.</p></div>`;
}
