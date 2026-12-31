// Live Ops wall: Lanes 1-7 + Iggy, one honest status surface.
// Honesty rule: a lane only reads "Working" while its feed is fresh.
// Stale working demotes to "Stale", never stays fake-live. Sample data
// is labeled Sample everywhere, including the feed line.
import { LANE_DEFS as FEED_DEFS, type LaneFeedEntry } from '../lane-feed';
export type LaneStatus = 'working' | 'waiting' | 'blocked' | 'idle' | 'stale' | 'none';
export interface LaneLink { label: string; href?: string }
export interface LaneOps {
  id: string; lane: string; name: string; task: string;
  status: Exclude<LaneStatus, 'stale' | 'none'>;
  updatedAt: number | null;
  receipt?: LaneLink; preview?: LaneLink;
  nextGate: string; skills: string[]; rules: string[]; checklist: string;
}
export const STALE_MS = 2 * 60 * 60 * 1000;
export const escOps = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function laneStatus(l: LaneOps, now: number): LaneStatus {
  if (l.updatedAt === null || !Number.isFinite(l.updatedAt)) return 'none';
  if (l.status === 'working' && now - l.updatedAt > STALE_MS) return 'stale';
  return l.status;
}
export function agoOps(ts: number | null, now: number): string {
  if (ts === null || !Number.isFinite(ts)) return 'no update yet';
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
export type FeedState = 'sample' | 'live' | 'stale' | 'none';
export function feedState(lanes: LaneOps[], sample: boolean, now: number): { state: FeedState; label: string; lastUpdateAt: number | null } {
  const times = lanes.map((l) => l.updatedAt).filter((t): t is number => t !== null && Number.isFinite(t));
  const lastUpdateAt = times.length ? Math.max(...times) : null;
  if (sample) return { state: 'sample', label: `Sample · last update ${agoOps(lastUpdateAt, now)}`, lastUpdateAt };
  if (lastUpdateAt === null) return { state: 'none', label: 'No feed yet · not live', lastUpdateAt };
  if (now - lastUpdateAt > STALE_MS) return { state: 'stale', label: `Stale · last update ${agoOps(lastUpdateAt, now)} · not live`, lastUpdateAt };
  return { state: 'live', label: `Live · updated ${agoOps(lastUpdateAt, now)}`, lastUpdateAt };
}
const STATUS_WORD: Record<LaneStatus, string> = { working: 'Working', waiting: 'Waiting', blocked: 'Blocked', idle: 'Idle', stale: 'Stale', none: 'No update' };
function linkHtml(kind: string, l?: LaneLink): string {
  if (!l) return `<span class="ops-link ops-none">${kind}: none yet</span>`;
  const inner = `${kind}: ${escOps(l.label)}`;
  return l.href ? `<a class="ops-link" href="${escOps(l.href)}">${inner}</a>` : `<span class="ops-link">${inner}</span>`;
}
export function liveOpsHtml(lanes: LaneOps[], opts: { sample: boolean; now: number }): string {
  const feed = feedState(lanes, opts.sample, opts.now);
  const counts = lanes.reduce<Record<string, number>>((a, l) => { const s = laneStatus(l, opts.now); a[s] = (a[s] ?? 0) + 1; return a; }, {});
  const summary = (['working', 'waiting', 'blocked', 'stale', 'idle', 'none'] as LaneStatus[])
    .filter((s) => counts[s]).map((s) => `${counts[s]} ${STATUS_WORD[s].toLowerCase()}`).join(' · ');
  const cards = lanes.map((l) => {
    const s = laneStatus(l, opts.now);
    return `<article class="ops-card" data-status="${s}">
      <header><span class="ops-lane">${escOps(l.lane)}</span><span class="ops-state"><i aria-hidden="true"></i>${STATUS_WORD[s]}</span></header>
      <h3>${escOps(l.name)}</h3>
      <p class="ops-task">${escOps(l.task)}</p>
      <p class="ops-meta">Updated ${agoOps(l.updatedAt, opts.now)} · Next gate: ${escOps(l.nextGate)}</p>
      <p class="ops-links">${linkHtml('Receipt', l.receipt)}${linkHtml('Preview', l.preview)}</p>
      <details class="ops-why"><summary>Skills, rules, checklist</summary>
        <p>Skills: ${l.skills.map(escOps).join(', ') || 'none listed'}</p>
        <p>Rules: ${l.rules.map(escOps).join(', ') || 'none listed'}</p>
        <p>Checklist: ${escOps(l.checklist)}</p>
      </details>
    </article>`;
  }).join('');
  return `<section class="ops-wall" aria-label="Live Ops wall">
    <div class="ops-head"><h2>Live Ops</h2><p class="ops-feed" data-feed="${feed.state}">${escOps(feed.label)}</p></div>
    <p class="ops-summary">${escOps(summary)}</p>
    <div class="ops-grid">${cards}</div>
  </section>`;
}
// Fictional sample lanes for the public tour. Times are relative so the
// stale demotion is visible: Lane 5 last updated 5h ago reads Stale.
export function sampleLanes(now: number): LaneOps[] {
  const h = 3600000, m = 60000;
  return [
    { id: 'iggy', lane: 'Iggy', name: 'CEO desk', task: 'Reviewing lane receipts', status: 'working', updatedAt: now - 4 * m, receipt: { label: 'Morning digest' }, preview: { label: 'Ops wall' }, nextGate: 'Marco review', skills: ['serrano-master'], rules: ['Receipts proof'], checklist: 'Master, gate slice' },
    { id: 'lane1', lane: 'Lane 1', name: 'Prospect Research', task: 'Auditing five prospects', status: 'working', updatedAt: now - 18 * m, receipt: { label: 'Audit pack' }, nextGate: 'Defendable five', skills: ['serrano-prospect-research'], rules: ['Competitor audit'], checklist: 'Lane 1 slice' },
    { id: 'lane2', lane: 'Lane 2', name: 'Demo Builder', task: 'Preview build in QA', status: 'waiting', updatedAt: now - 42 * m, preview: { label: 'Demo preview' }, nextGate: 'Lane 6 pass', skills: ['serrano-spec-demo-builder'], rules: ['Pre-build gate'], checklist: 'Lane 2 slice' },
    { id: 'lane3', lane: 'Lane 3', name: 'Outreach Drafts', task: 'Drafts in 24h review', status: 'waiting', updatedAt: now - 65 * m, receipt: { label: 'Draft pack' }, nextGate: 'Review window', skills: ['serrano-outreach-drafts'], rules: ['24h review'], checklist: 'Lane 3 slice' },
    { id: 'lane4', lane: 'Lane 4', name: 'Proposals', task: 'Discovery template check', status: 'idle', updatedAt: now - 3 * h, nextGate: 'First reply', skills: ['serrano-proposals'], rules: ['v5.4 pricing'], checklist: 'Lane 4 slice' },
    { id: 'lane5', lane: 'Lane 5', name: 'Content', task: 'Carousel draft', status: 'working', updatedAt: now - 5 * h, preview: { label: 'Carousel v9' }, nextGate: 'Marco approval', skills: ['serrano-portfolio-content'], rules: ['No post unapproved'], checklist: 'Lane 5 slice' },
    { id: 'lane6', lane: 'Lane 6', name: 'Ops and QA', task: 'Verifying preview build', status: 'working', updatedAt: now - 9 * m, receipt: { label: 'QA receipt' }, nextGate: 'Preview gate', skills: ['serrano-ops-qa'], rules: ['No evidence, no pass'], checklist: 'Lane 6 slice' },
    { id: 'lane7', lane: 'Lane 7', name: 'Sender', task: 'Queue held for review', status: 'blocked', updatedAt: now - 30 * m, nextGate: 'Exact approval', skills: ['serrano-sender-publisher'], rules: ['Approved copy only'], checklist: 'Lane 7 slice' },
  ];
}

// Real dashboard mapping: lanes read the existing bot status feed.
// No matching bot or no timestamp reads "No update", never invented work.
export interface BotFeed { key: string; name: string; title: string; status: string; updatedAt: number | null }
const LANE_DEFS = [
  ['iggy', 'Iggy', 'CEO desk', /iggy/i, 'serrano-master'],
  ['lane1', 'Lane 1', 'Prospect Research', /prospect|research/i, 'serrano-prospect-research'],
  ['lane2', 'Lane 2', 'Demo Builder', /demo|builder/i, 'serrano-spec-demo-builder'],
  ['lane3', 'Lane 3', 'Outreach Drafts', /outreach|draft/i, 'serrano-outreach-drafts'],
  ['lane4', 'Lane 4', 'Proposals', /proposal/i, 'serrano-proposals'],
  ['lane5', 'Lane 5', 'Content', /content|portfolio/i, 'serrano-portfolio-content'],
  ['lane6', 'Lane 6', 'Ops and QA', /ops|qa/i, 'serrano-ops-qa'],
  ['lane7', 'Lane 7', 'Sender', /sender|publisher/i, 'serrano-sender-publisher'],
] as const;
export function lanesFromBots(bots: BotFeed[] | undefined): LaneOps[] {
  return LANE_DEFS.map(([id, lane, name, re, skill]) => {
    const b = (bots ?? []).find((x) => re.test(`${x.key} ${x.name} ${x.title}`));
    const raw = (b?.status ?? '').toLowerCase();
    const status = raw.includes('wait') ? 'waiting' : raw.includes('block') || raw.includes('error') ? 'blocked' : raw.includes('work') ? 'working' : 'idle';
    return { id, lane, name, task: b ? b.title : 'No lane feed yet', status, updatedAt: b?.updatedAt ?? null, nextGate: 'See lane receipt', skills: [skill], rules: ['Receipts proof'], checklist: `${lane} slice` } as LaneOps;
  });
}

// Real lane feed mapping: reported lanes show their real task/receipt/
// preview/gate; lanes that never reported read "No lane feed yet" with no
// timestamp, never invented work or fake freshness.
export function lanesFromFeed(entries: LaneFeedEntry[] | undefined): LaneOps[] {
  const byId = new Map((entries ?? []).map((e) => [e.id, e]));
  return FEED_DEFS.map((d) => {
    const e = byId.get(d.id);
    if (!e) return { id: d.id, lane: d.lane, name: d.name, task: 'No lane feed yet', status: 'idle', updatedAt: null, nextGate: 'First lane report', skills: [d.skill], rules: ['Receipts proof'], checklist: d.checklist } as LaneOps;
    return {
      id: d.id, lane: d.lane, name: d.name, task: e.task, status: e.status, updatedAt: e.updatedAt,
      receipt: e.receipt ? { label: e.receipt.at ? `${e.receipt.label} · ${agoOps(e.receipt.at, e.updatedAt)}` : e.receipt.label, href: e.receipt.href } : undefined,
      preview: e.preview, nextGate: e.nextGate,
      skills: e.skills.length ? e.skills : [d.skill], rules: e.rules.length ? e.rules : ['Receipts proof'],
      checklist: e.checklist,
    } as LaneOps;
  });
}
