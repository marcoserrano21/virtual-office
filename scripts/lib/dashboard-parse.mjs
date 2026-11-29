// 1.8.0: turn the markdown files the bots write on the box into dashboard rows.
// Pure: every function takes a file name and its text and returns plain objects, so
// scripts/test-dashboard.mjs can feed it fictional fixtures. scripts/sync-dashboard.mjs does
// the file reading. Rules (docs/CURRENT-STATE.md (Dashboard)):
//  - Only what a file actually says. No guessing a status: a file without a status line is
//    "Draft prepared" for a message only if it is clearly a draft, otherwise it is skipped.
//  - Short fields only: names, areas, a one-line note, statuses, dates. Never message bodies,
//    links, addresses or phone numbers (src/dashboard-model.ts strips those again).
//  - The latest status line in a file wins (bots append "Status update" lines over time).

export const COMM = { draft: 'Draft prepared', awaiting: "Awaiting Marco's approval", approved: 'Approved', sent: 'Sent', follow: 'Follow-up required' };

/** Lowercase dash id from any text, max 80 chars. */
export function slug(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}
/** Name key for matching the same business across files ("The Salon at X" = "Salon at X"). */
export function nameKey(s) {
  return slug(String(s).replace(/^the\s+/i, ''));
}
/** YYYY-MM-DD at the start of a file name, or null. */
export function dateOf(file) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(file.split('/').pop() ?? '');
  return m ? m[1] : null;
}
const heading = (text) => (/^#\s+(.+)$/m.exec(text)?.[1] ?? '').trim();
const isTest = (file, text) => /(^|\/)simulation\//.test(file) || /\b(TEST|EXAMPLE)\s*\/\s*FICTIONAL\b/.test(heading(text));
const stripTestTag = (h) => h.replace(/^(TEST|EXAMPLE)\s*\/\s*FICTIONAL:\s*/i, '');

/**
 * Classify one status line into Marco's five message states, or null. Negations like
 * "NOT sent", "Nothing sent" or "Not marked Sent until..." are removed first, so a line
 * that only says what did not happen never counts as sent.
 */
export function classifyStatus(line) {
  let s = ` ${line} `.replace(/\*+/g, ' ');
  s = s.replace(/\b(not|never|nothing|no one|isn't|wasn't|hasn't)\b[^.;\n]{0,40}?\bsent\b/gi, ' ');
  s = s.replace(/\bsent\b[^.;\n]{0,12}\buntil\b/gi, ' ');
  if (/follow[- ]?up required/i.test(s)) return COMM.follow;
  if (/\bsent\b/i.test(s)) return COMM.sent;
  if (/awaiting marco['’]?s approval|awaiting (his|marco['’]?s) (ok|approval)/i.test(s)) return COMM.awaiting;
  if (/\bapproved\b/i.test(s) && !/awaiting/i.test(s)) return COMM.approved;
  if (/\bdraft\b/i.test(s)) return COMM.draft;
  return null;
}

/** Every status statement in a file, oldest first: "Status: ..." lines and the line after a "Status update" heading. */
export function statusLines(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^#+\s*status update\b/i.test(l.trim())) {
      const next = lines.slice(i + 1).find((x) => x.trim());
      if (next) out.push(next);
      continue;
    }
    if (/\bstatus( update)?\b[^:\n]*:/i.test(l)) out.push(l.slice(l.search(/\bstatus/i)));
  }
  return out;
}
export function latestStatus(text) {
  let st = null;
  for (const l of statusLines(text)) st = classifyStatus(l) ?? st;
  return st;
}

const CONF = ['low to medium', 'medium to high', 'low', 'medium', 'high'];
export function confidenceOf(text) {
  const m = /confidence[^.\n]{0,80}?\b(low to medium|medium to high|low-medium|medium-high|low|medium|high)\b/i.exec(text);
  if (!m) return null;
  const v = m[1].toLowerCase().replace('low-medium', 'low to medium').replace('medium-high', 'medium to high');
  return CONF.includes(v) ? v : null;
}
const byOf = (text) => /prepared by ([A-Z][\w-]+)|reviewed by ([A-Z][\w-]+)|drafted [^.]*? by ([A-Z][\w-]+)|written [^.]*? by ([A-Z][\w-]+)|\(([A-Z][\w-]+)\),? (?:mon|tue|wed|thu|fri|sat|sun)/i.exec(text)?.slice(1).find(Boolean) ?? null;

// ---------- prospects ----------

/** "# Prospect brief: Name (Area)" from one prospect brief. */
export function parseProspectBrief(file, text) {
  const h = stripTestTag(heading(text));
  const m = /^prospect brief[:,]\s*(.+?)(?:\s*\(([^)]+)\))?\s*$/i.exec(h);
  if (!m) return [];
  const st = statusLines(text).map((l) => l.toLowerCase()).join(' ');
  const status = /\bdropped\b|\bskip(ped)?\b/.test(st) ? 'Dropped' : /internal review|awaiting internal/.test(st) ? 'In review' : 'Recommended';
  const check = briefCheckOf(text);
  return [{ name: m[1].trim(), area: m[2]?.trim() ?? null, status, found: dateOf(file), by: byOf(text), confidence: confidenceOf(text), note: null, test: isTest(file, text), source: file.split('/').pop(), ...(check ? { check } : {}) }];
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/**
 * 2.2: the brief's browser-check line, as scripts/verify-links.mjs prints it:
 *   "Checked in a browser: yes, Nov 28, 2026, 390 and 1280 px, 14 visible CTAs, 0 broken"
 *   "Checked in a browser: could not check, Nov 28, 2026 (bot wall)"
 * A brief that says something is broken (a broken link, a dead link, a 404) without a passing
 * line is an "unverified" claim, and the dashboard flags it. No line and no claim: null.
 */
export function briefCheckOf(text) {
  const line = /^.*checked in a browser:\s*(yes|no|could not check)\b(.*)$/im.exec(text);
  const rest = line ? text.replace(line[0], '') : text;
  const claim = /\bbroken\b|\bdead links?\b|\b404\b/i.test(rest);
  let on = null;
  if (line) {
    const iso = /(\d{4}-\d{2}-\d{2})/.exec(line[2]);
    const us = /\b([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})/.exec(line[2]);
    on = iso ? iso[1] : us && MONTHS[us[1].toLowerCase()] ? `${us[3]}-${String(MONTHS[us[1].toLowerCase()]).padStart(2, '0')}-${us[2].padStart(2, '0')}` : null;
  }
  const num = (re) => { const m = line ? re.exec(line[2]) : null; return m ? Number(m[1]) : null; };
  const state = line?.[1].toLowerCase() === 'yes' ? 'checked' : line?.[1].toLowerCase() === 'could not check' ? 'blocked' : null;
  if (state === 'checked') return { state, on, ctas: num(/(\d+)\s+visible/i), broken: num(/(\d+)\s+broken/i) };
  if (claim) return { state: 'unverified', on, ctas: null, broken: null };
  return state ? { state, on, ctas: null, broken: null } : null;
}

/** "## Prospect N: Name (what and where)" sections of a weekly prospect brief. */
export function parseWeeklyBrief(file, text) {
  const h = heading(text);
  if (!/weekly prospect brief/i.test(h)) return [];
  const by = /\(([A-Z][\w-]+)\)/.exec(h)?.[1] ?? null;
  const out = [];
  const re = /^##\s*Prospect\s*\d+\s*:\s*(.+?)(?:\s*\(([^)]*)\))?\s*$/gim;
  let m;
  while ((m = re.exec(text))) out.push({ name: m[1].trim(), area: m[2]?.trim() ?? null, status: 'Recommended', found: dateOf(file), by, confidence: null, note: null, test: isTest(file, text), source: file.split('/').pop() });
  return out;
}

/**
 * The running log (recommended-log.md): "- YYYY-MM-DD Name, url , verdict (reason)" lines,
 * plus "EXCLUDED YYYY-MM-DD (...): A (url) and B (url)" lines that drop prospects.
 */
export function parseProspectLog(file, text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.replace(/^\s*[-*]\s*/, '').trim();
    const ex = /^EXCLUDED\s+(\d{4}-\d{2}-\d{2})[^:]*:\s*(.+?)(?:\.\s*Do not.*)?$/i.exec(l);
    if (ex) {
      // names are separated by "and" or commas after each "(site)": "A (a.com) and B and C (b.com)"
      const parts = /\(/.test(ex[2]) ? ex[2].split(/\)\s*(?:,\s*(?:and\s+)?|and\s+)/) : ex[2].split(/\s+and\s+|,\s+/);
      for (const part of parts) {
        const name = part.replace(/\([^)]*\)?/g, '').replace(/[.]+$/, '').trim();
        if (name) out.push({ name, status: 'Dropped', found: null, note: null, drop: true });
      }
      continue;
    }
    const m = /^(\d{4}-\d{2}-\d{2})\s+(.+?),\s*(?:https?:\/\/\S+|www\.\S+)\s*,\s*(.+)$/.exec(l);
    if (!m) continue;
    const verdict = m[3];
    const reason = /\(([^)]+)\)\s*$/.exec(verdict)?.[1] ?? null;
    const v = verdict.toLowerCase();
    const status = /not recommended/.test(v) ? 'Not a fit' : /covered by|brief/.test(v) ? 'In review' : /recommended/.test(v) ? 'Recommended' : 'New';
    out.push({ name: m[2].trim(), status, found: m[1], note: reason, source: file.split('/').pop() });
  }
  return out;
}

/** Business type and town, without street addresses: "Cafe, 12 Main St, Orlando" -> "Cafe, Orlando". */
export function tidyArea(a) {
  if (!a) return null;
  const parts = String(a).split(/\s*,\s*/).filter((p) => p && !/^\d+\s+\S/.test(p));
  return parts.join(', ') || null;
}

const RANK = { New: 0, Recommended: 1, 'In review': 2, 'Outreach drafted': 3, Contacted: 4, 'Not a fit': 5, Dropped: 6 };
/** Merge prospect rows by business name. Later stages win; a drop always wins; details fill in. */
export function mergeProspects(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = nameKey(r.name);
    const cur = by.get(k);
    if (!cur) { if (!r.drop) by.set(k, { area: null, by: null, confidence: null, note: null, test: false, source: null, found: null, ...r }); else by.set(k, { area: null, by: null, confidence: null, note: null, test: false, source: null, found: null, ...r, drop: undefined }); continue; }
    const status = r.status === 'Dropped' || cur.status === 'Dropped' ? 'Dropped' : RANK[r.status] > RANK[cur.status] ? r.status : cur.status;
    by.set(k, {
      ...cur,
      name: cur.name.length >= r.name.length ? cur.name : r.name,
      area: cur.area ?? r.area ?? null,
      by: cur.by ?? r.by ?? null,
      confidence: cur.confidence ?? r.confidence ?? null,
      note: cur.note ?? r.note ?? null,
      found: [cur.found, r.found].filter(Boolean).sort()[0] ?? null,
      source: cur.source ?? r.source ?? null,
      ...((cur.check ?? r.check) ? { check: cur.check ?? r.check } : {}),
      test: cur.test || !!r.test,
      status,
    });
  }
  return [...by.values()].map(({ drop, ...p }) => ({ id: slug(p.name), ...p, area: tidyArea(p.area) }));
}

// ---------- communications ----------

/** Is this file a client message (draft, review, reply or outreach)? */
export function isCommunication(file, text) {
  const f = file.split('/').pop().toLowerCase();
  if (!/(outreach|reply|review)/.test(f)) return false;
  return statusLines(text).length > 0;
}

export function parseCommunication(file, text) {
  if (!isCommunication(file, text)) return [];
  const status = latestStatus(text);
  if (!status) return [];
  const h = stripTestTag(heading(text));
  // "Example Florist: outreach draft, Yor review (Jan 7)", "Yor review: Sample Bakery outreach draft",
  // "Proposal reply, Test Shop Co."
  let who = null, title = h;
  let m;
  if ((m = /^(?:\w+ review):\s*(.+?)\s+(outreach|reply|proposal|follow-up)\b(.*)$/i.exec(h))) { who = m[1]; title = `${m[2][0].toUpperCase()}${m[2].slice(1)}${m[3]}`.trim(); }
  else if ((m = /^(.+?):\s*(.+)$/.exec(h))) { who = m[1]; title = m[2]; }
  else if ((m = /^(.+?),\s*([^,]+)$/.exec(h))) { title = m[1]; who = m[2]; }
  title = title.replace(/\s*\((?:[A-Z][a-z]{2} \d{1,2}, \d{4}|[A-Z][a-z]{2} \d{1,2})\)\s*$/, '').trim();
  // "outreach draft, Yor review" -> "Outreach draft", reviewed by Yor
  let reviewer = null;
  const rv = /,\s*([A-Z][\w-]+) review$/.exec(title);
  if (rv) { reviewer = rv[1]; title = title.slice(0, rv.index).trim(); }
  const hm = /^([A-Z][\w-]+) review:/.exec(h);
  if (hm) reviewer = hm[1];
  title = title ? title[0].toUpperCase() + title.slice(1) : title;
  const channel = /^##\s*(?:edited\s+)?draft\s*\(([^)]+)\)/im.exec(text)?.[1] ?? (/^##\s*email\b/im.test(text) ? 'Email' : null);
  const base = file.split('/').pop().replace(/\.md$/, '');
  return [{ id: slug(base), title: title || 'Message', who: who?.trim() ?? null, channel: channel ? channel[0].toUpperCase() + channel.slice(1) : null, status, updated: dateOf(file), by: reviewer ?? byOf(text), test: isTest(file, text), source: file.split('/').pop() }];
}

// ---------- projects ----------

/**
 * Projects come from scope and proposal files that share a date-slug prefix (for example
 * 2026-11-09-test-bakery-scope.md and ...-proposal-reply.md). Stage: a proposal message
 * marked Sent is "Proposal sent", any proposal file is "Proposal", a scope alone is "Scoping".
 */
export function parseProjects(files) {
  const groups = new Map();
  for (const { file, text } of files) {
    const base = file.split('/').pop().replace(/\.md$/, '');
    const m = /^(\d{4}-\d{2}-\d{2}-.+?)-(scope|proposal(?:-reply)?|pricing|tech-estimate)$/.exec(base);
    if (!m) continue;
    const g = groups.get(m[1]) ?? { key: m[1], parts: {} };
    g.parts[m[2]] = { file, text };
    groups.set(m[1], g);
  }
  const out = [];
  for (const g of groups.values()) {
    if (!g.parts.scope && !g.parts.proposal && !g.parts['proposal-reply']) continue;
    const any = g.parts.scope ?? g.parts['proposal-reply'] ?? g.parts.proposal;
    const h = stripTestTag(heading(any.text));
    // "Scope lock, Order Form for Test Shop Co."
    const m = /,\s*(.+?)\s+for\s+(.+?)\.?$/.exec(h) ?? /,\s*(.+)$/.exec(h);
    const title = m ? m[1] : h;
    const client = m && m[2] ? m[2] : null;
    const prop = g.parts['proposal-reply'] ?? g.parts.proposal;
    const stage = prop && latestStatus(prop.text) === COMM.sent ? 'Proposal sent' : prop ? 'Proposal' : 'Scoping';
    out.push({ id: slug(g.key), title, client, stage, updated: dateOf(any.file), value: null, test: isTest(any.file, any.text), source: any.file.split('/').pop() });
  }
  return out;
}

// ---------- scorecards ----------

const FUNNEL_LABELS = [
  ['prospects', /prospects (identified|found)/i],
  ['qualified', /qualified/i],
  ['approved', /outreach (approved|you approved)/i],
  ['sent', /outreach sent/i],
  ['discovery', /discovery/i],
  ['proposals', /proposals?/i],
  ['clients', /clients?( acquired)?/i],
  ['delivered', /projects? delivered/i],
  ['revenue', /revenue/i],
];
/** "Nov 9, 2026" -> "2026-11-09" (a calendar day, read as UTC so it never shifts). */
function isoDay(s) {
  if (!s) return null;
  const t = Date.parse(`${s.replace(/\./, '')} UTC`);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}
const numOrNull = (s) => {
  if (s === undefined || s === null) return null;
  const t = String(s).trim().toLowerCase();
  if (!t || /unknown|n\/a|\?/.test(t)) return null;
  const m = /\$?\s*([\d,]+(?:\.\d+)?)/.exec(t);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

/**
 * A weekly scorecard in the format from /workspace/strategy/weekly-scorecard-format.md, saved
 * as a .md file (one per week), or a .json file already in the Scorecard shape. Funnel lines
 * look like "1 Prospects identified: 4 / 4" or "| Prospects found | 4 | unknown |".
 * Unknown stays unknown (null).
 */
export function parseScorecard(file, text) {
  if (file.endsWith('.json')) {
    try { const j = JSON.parse(text); return j && typeof j === 'object' && j.week ? [j] : []; } catch { return []; }
  }
  const week = /week of\s+(\d{4}-\d{2}-\d{2})/i.exec(text)?.[1] ?? isoDay(/week of\s+([A-Z][a-z]+\.? \d{1,2},? \d{4})/i.exec(text)?.[1]) ?? dateOf(file);
  if (!week) return [];
  const funnel = {};
  for (const [k] of FUNNEL_LABELS) funnel[k] = { week: null, total: null };
  const seen = new Set();
  for (const raw of text.split(/\r?\n/)) {
    // only the numbered funnel lines or table rows, so "Open client items: ..." never counts
    if (!/^\s*(\d+[.)]?\s+|\|)/.test(raw)) continue;
    const l = raw.replace(/^\s*\d+[.)]?\s+/, '').trim();
    for (const [k, re] of FUNNEL_LABELS) {
      if (seen.has(k) || !re.test(l)) continue;
      if (k === 'sent' && !/sent/i.test(l)) continue;
      if (k === 'approved' && /sent/i.test(l)) continue;
      if (k === 'proposals' && /delivered|clients/i.test(l)) continue;
      if (k === 'clients' && /delivered|projects/i.test(l)) continue;
      if (k === 'qualified' && /prospects/i.test(l) && !/^qualified/i.test(l)) continue;
      // "Revenue collected: $0 / $1,250", "1 Prospects identified 3 / 3" or a table row
      const m = re.exec(l);
      const rest = l.includes(':') ? l.slice(l.indexOf(':') + 1) : l.slice(m.index + m[0].length).replace(/^[^\d$?a-z]*?(?=[\d$?]|unknown)/i, '');
      const cells = l.includes('|') ? l.split('|').map((c) => c.trim()).filter(Boolean).slice(1) : rest.split(/\s*\/\s*/);
      funnel[k] = { week: numOrNull(cells[0]), total: numOrNull(cells[1]) };
      seen.add(k);
      break;
    }
  }
  const hours = /hours used:\s*([^\n]+)/i.exec(text)?.[1] ?? '';
  const hn = [...hours.matchAll(/(\d+(?:\.\d+)?|unknown|x)/gi)].map((m) => numOrNull(m[1]));
  const line = (label) => /^\s*(?:one\s+)?LABEL:\s*(.+)$/im.source.replace('LABEL', label);
  return [{
    week,
    funnel,
    hours: { used: hn[0] ?? null, planned: hn[1] ?? null, max: hn[2] ?? null },
    blocker: new RegExp(line('blocker'), 'im').exec(text)?.[1]?.trim() ?? null,
    next: new RegExp(line('next action'), 'im').exec(text)?.[1]?.trim() ?? null,
    source: file.split('/').pop(),
  }];
}

/** Build a whole snapshot from {file, text} lists. Links prospects to their messages. */
export function buildSnapshot({ prospectFiles = [], simulationFiles = [], scorecardFiles = [], now = Date.now(), example = false }) {
  const pRows = [];
  const comms = [];
  for (const { file, text } of [...prospectFiles, ...simulationFiles]) {
    const name = file.split('/').pop();
    if (/recommended-log\.md$/.test(name)) pRows.push(...parseProspectLog(file, text));
    else if (/weekly-prospect-brief/.test(name)) pRows.push(...parseWeeklyBrief(file, text));
    else if (isCommunication(file, text)) comms.push(...parseCommunication(file, text));
    else pRows.push(...parseProspectBrief(file, text));
  }
  // a prospect with a message moves to "Outreach drafted", or "Contacted" once one is sent
  for (const c of comms) {
    if (!c.who) continue;
    pRows.push({ name: c.who, status: c.status === COMM.sent ? 'Contacted' : 'Outreach drafted', found: null, note: null, test: c.test });
  }
  const prospects = mergeProspects(pRows).sort((a, b) => (b.found ?? '').localeCompare(a.found ?? '') || a.name.localeCompare(b.name));
  // one row per message id (a file can only appear once)
  const seen = new Set();
  const communications = comms.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true))).sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));
  const projects = parseProjects([...prospectFiles, ...simulationFiles]);
  const scorecards = scorecardFiles.flatMap(({ file, text }) => parseScorecard(file, text));
  return { version: 1, generatedAt: now, example, scorecards, prospects, communications, projects };
}
