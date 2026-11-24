// 2.0: the detail text behind each dashboard row, and the freelancer shelf. Pure: takes the
// {file, text, mtime} lists sync-dashboard.mjs read from /workspace/briefs and
// /workspace/strategy, plus the rows buildSnapshot made, and returns
//   bodies: [{ key, title, source, text, links }]   sanitized here AND again by the Worker
//   shelf:  [{ id, title, group, source, updated, test }]
// Rules: only text a bot or Marco actually wrote. A row whose file can't be found gets no
// body, and the page says so. Chat transcripts are not on the box, so none are made up.
import { sanitizeBody, cleanAllowed } from '../../src/dashboard-sanitize.ts';
import { slug, nameKey, dateOf } from './dashboard-parse.mjs';

const base = (f) => f.split('/').pop();
const heading = (text) => (/^#\s+(.+)$/m.exec(text)?.[1] ?? '').trim();
const stripTag = (h) => h.replace(/^(TEST|EXAMPLE)\s*\/\s*FICTIONAL:\s*/i, '');
const isTest = (file, text) => /(^|\/)simulation\//.test(file) || /\b(TEST|EXAMPLE)\s*\/\s*FICTIONAL\b/.test(heading(text));
const URLS = /https:\/\/[^\s<>()"'`\]]+/g;
/** Day in ET from a file time. */
const etDay = (ms) => (ms ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms) : null);

/** The prospect's own public site: https links on Website / Site / URL lines, or the log entry. */
export function siteLinks(text) {
  const out = [];
  for (const l of text.split(/\r?\n/)) {
    if (!/^\s*[-*]?\s*\**\s*(website|site|url|web|homepage)\b/i.test(l) && !/^\s*[-*]?\s*\d{4}-\d{2}-\d{2}\s+.+?,\s*https:\/\//.test(l)) continue;
    for (const m of l.match(URLS) ?? []) out.push(m.replace(/[.,;:!?]+$/, ''));
  }
  return cleanAllowed(out.map((u) => { try { const x = new URL(u); return `https://${x.hostname}`; } catch { return ''; } }).filter(Boolean));
}

/** "## Prospect N: Name ..." section of a weekly brief. */
function weeklySection(text, name) {
  const lines = text.split(/\r?\n/);
  const k = nameKey(name);
  const i = lines.findIndex((l) => /^##\s*Prospect\s*\d+\s*:/i.test(l) && nameKey(l.replace(/^##\s*Prospect\s*\d+\s*:\s*/i, '').replace(/\s*\(.*$/, '')) === k);
  if (i < 0) return null;
  let j = i + 1;
  while (j < lines.length && !/^##\s/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
/** Lines of recommended-log.md that name the business. */
function logLines(text, name) {
  const k = nameKey(name);
  const hit = text.split(/\r?\n/).filter((l) => nameKey(l).includes(k));
  return hit.length ? `# Prospect log, ${name}\n\n${hit.join('\n')}` : null;
}

const SHELF_RULES = [
  [/pitch|pricing|evidence/i, 'Pitch and pricing'],
  [/scope|proposal|estimate/i, 'Proposals and scope'],
  [/payment|invoic|stripe/i, 'Payments'],
  [/scorecard/i, 'Scorecards'],
];
const groupOf = (file) => SHELF_RULES.find(([re]) => re.test(base(file)))?.[1] ?? 'Other';

export function buildDetail({ snapshot, prospectFiles = [], simulationFiles = [], scorecardFiles = [], strategyFiles = [] }) {
  const briefs = [...prospectFiles, ...simulationFiles];
  const byBase = new Map(briefs.map((f) => [base(f.file), f]));
  const logFile = prospectFiles.find((f) => base(f.file) === 'recommended-log.md');
  const bodies = [];
  const add = (key, title, source, text, links = []) => {
    const t = sanitizeBody(text, links);
    if (t) bodies.push({ key, title, source, text: t, links: cleanAllowed(links) });
  };

  // each prospect's own site, from its brief and the log
  const sites = new Map();
  for (const p of snapshot.prospects) {
    const f = p.source ? byBase.get(p.source) : null;
    const fromLog = logFile ? siteLinks(logFile.text.split(/\r?\n/).filter((l) => nameKey(l).includes(nameKey(p.name))).join('\n')) : [];
    const own = f && !/weekly-prospect-brief|recommended-log/.test(f.file) ? siteLinks(f.text) : [];
    sites.set(nameKey(p.name), cleanAllowed([...own, ...fromLog]));
  }

  for (const p of snapshot.prospects) {
    const f = p.source ? byBase.get(p.source) : null;
    if (!f) continue;
    const name = base(f.file);
    const text = name === 'recommended-log.md' ? logLines(f.text, p.name) : /weekly-prospect-brief/.test(name) ? weeklySection(f.text, p.name) : f.text;
    if (text) add(`prospect:${p.id}`, p.name, name, text, sites.get(nameKey(p.name)));
  }
  for (const c of snapshot.communications) {
    const f = c.source ? byBase.get(c.source) : null;
    if (f) add(`comm:${c.id}`, `${c.who ?? 'Message'}: ${c.title}`, base(f.file), f.text, c.who ? sites.get(nameKey(c.who)) ?? [] : []);
  }
  for (const pr of snapshot.projects) {
    // every file of the project: <date>-<name>-scope.md, -proposal.md, -proposal-reply.md, -pricing.md, -tech-estimate.md
    const parts = briefs.filter((f) => slug(base(f.file).replace(/\.md$/, '').replace(/-(scope|proposal(?:-reply)?|pricing|tech-estimate)$/, '')) === pr.id && /-(scope|proposal(?:-reply)?|pricing|tech-estimate)\.md$/.test(f.file));
    if (!parts.length) continue;
    const order = ['scope', 'proposal', 'proposal-reply', 'pricing', 'tech-estimate'];
    parts.sort((a, b) => order.findIndex((o) => a.file.endsWith(`-${o}.md`)) - order.findIndex((o) => b.file.endsWith(`-${o}.md`)));
    add(`project:${pr.id}`, pr.title, base(parts[0].file), parts.map((f) => `## From ${base(f.file)}\n\n${f.text}`).join('\n\n'), pr.client ? sites.get(nameKey(pr.client)) ?? [] : []);
  }
  for (const s of snapshot.scorecards) {
    const f = scorecardFiles.find((x) => base(x.file) === s.source);
    if (f) add(`scorecard:${s.week}`, `Scorecard, week of ${s.week}`, base(f.file), f.text);
  }

  // the shelf: strategy files, the scorecards, prospect briefs, and proposal and scope files
  const shelf = [];
  const seen = new Set();
  const shelve = (f, group, prefix = '', links = []) => {
    if (!/\.md$/i.test(f.file)) return;
    const id = slug(`${prefix}${base(f.file).replace(/\.md$/i, '')}`);
    if (seen.has(id)) return;
    const title = stripTag(heading(f.text)) || base(f.file).replace(/\.md$/i, '').replace(/[-_]+/g, ' ');
    const text = sanitizeBody(f.text, links);
    if (!text) return;
    seen.add(id);
    bodies.push({ key: `file:${id}`, title, source: base(f.file), text, links: cleanAllowed(links) });
    shelf.push({ id, title, group, source: base(f.file), updated: dateOf(f.file) ?? etDay(f.mtime), test: isTest(f.file, f.text) });
  };
  for (const f of strategyFiles) shelve(f, groupOf(f.file));
  for (const f of scorecardFiles) shelve(f, 'Scorecards', 'scorecard-');
  for (const f of briefs) {
    const n = base(f.file);
    if (/-(scope|proposal(?:-reply)?|pricing|tech-estimate)\.md$/.test(n)) shelve(f, 'Proposals and scope', 'brief-');
    else if (/^\d{4}-\d{2}-\d{2}-.+\.md$/.test(n) && !/(outreach|reply|review|answers)/.test(n) && /prospect brief|weekly prospect brief/i.test(heading(f.text))) shelve(f, 'Prospect briefs', 'brief-', siteLinks(f.text));
  }
  return { bodies, shelf };
}
