import * as THREE from 'three';
import { TEAM, COLORS, COMING_SOON, byKey, directReports, collaborators, type TeamMember } from './team';
import type { BotAgent } from './scene/agents';
import { ABOUT_ME, WORDMARK } from './copy';
import { FACES, DEFAULT_FACE } from './scene/faces';
import { HAIR_SPECS, DEFAULT_HAIR } from './scene/hair';
import { classify, ageLabel, agoLabel, validTs, type Freshness } from './freshness';
import { etMidnight } from './time';
import { GLASS, OFFICES, KILLUA_OFFICE } from './scene/layout';
import { feedKnown, feedWords, filterOfKind, officeNow, cardText, relTime, type Filter, type FeedState } from './status-view';
export { relTime };

/**
 * Set by main: the demo has no real chats to open. feed (Phase 1.1): see FeedState in
 * status-view.ts (unknown, error, stale, ok). lastOkAt: when the state last fetched OK.
 */
export const uiFlags: { demo: boolean; feed: FeedState; lastOkAt: number | null } = { demo: false, feed: 'unknown', lastOkAt: null };

// classify() wants midnight ET for "today"; that only changes once a day, so cache it.
let dayKey = 0, dayStartMs = 0;
function dayStart(now: number) {
  const k = Math.floor(now / 3600000);
  if (k !== dayKey) { dayKey = k; dayStartMs = etMidnight(now); }
  return dayStartMs;
}

/** Phase 1: what this bot's status means right now (see src/freshness.ts). */
export function freshOf(a: BotAgent, now = officeNow()): Freshness {
  return classify(a.eff, now, dayStart(now));
}

/**
 * Who a blocked bot is blocked on, from its blockedOn field. The server requires blockedOn
 * with blocked, so this is null only for a bot id the roster no longer has; the labels then
 * just say "Blocked" rather than guess a name.
 */
export function blockedOnName(a: BotAgent): string | null {
  const w = a.eff.with;
  const id = w && w.mode === 'blocked' ? w.ids[0] : undefined;
  return id ? TEAM.find((m) => m.botId === id)?.shortName ?? null : null;
}

/** Phase 1: which filter chip a bot is under, by what its status means now. */
export function filterOfAgent(a: BotAgent, now = officeNow()): Filter {
  return feedKnown(uiFlags.feed, uiFlags.demo) ? filterOfKind(freshOf(a, now).kind) : 'none';
}
export const reduceMotion = () => document.documentElement.dataset.reduceMotion === '1';

/** Phase 1: the dot class for a bot, by what its status means now. */
export function dotOf(a: BotAgent, now = officeNow()): string {
  if (a.member.scenery) return 'none';
  if (!feedKnown(uiFlags.feed, uiFlags.demo)) return 'none';
  const k = freshOf(a, now).kind;
  return k === 'none' || k === 'quiet' || k === 'unknown' ? 'none' : k === 'history' ? 'idle' : k === 'stale' ? 'working' : a.eff.state;
}

/** The plain status words. Ages ride along on waiting, error, done and blocked. */
export function stateLabel(a: BotAgent, now = officeNow()) {
  if (a.member.scenery) return 'Scenery · archival';
  const words = feedWords(uiFlags.feed, uiFlags.demo);
  if (words) return words;
  const f = freshOf(a, now);
  switch (f.kind) {
    case 'none': return 'No update yet';
    case 'unknown': return 'Update time unknown';
    case 'quiet': return `No recent update${validTs(a.eff.updatedAt) ? ` (last seen ${agoLabel(f.ageMs)})` : ''}`;
    case 'stale': return 'Working (no update in 2+ hr)';
    case 'working': return 'Working';
    case 'waiting': return `Waiting on you for ${ageLabel(f.ageMs)}`;
    case 'blocked': { const on = blockedOnName(a); return `Blocked${on ? ` on ${on}` : ''}${f.ageMs! >= 60000 ? ` for ${ageLabel(f.ageMs)}` : ''}`; }
    case 'error': return `Hit a problem${f.ageMs! >= 60000 ? `, ${agoLabel(f.ageMs)}` : ''}`;
    case 'done': return `Done${f.ageMs! >= 60000 ? `, ${agoLabel(f.ageMs)}` : ', just now'}`;
    case 'history': return 'Done before today';
    default: return 'Idle';
  }
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ---------- tags ----------

interface TagEl { el: HTMLDivElement; key: string; st: string; stale: boolean; line: string; words: string; x: number; y: number; w: number; h: number; vis: boolean; expanded: boolean; faded: boolean; hiddenAt: number; boostUntil: number }

export class Tags {
  private tags = new Map<string, TagEl>();
  private v = new THREE.Vector3();
  hovered: string | null = null;
  /** Reduce motion: crowded-out tags stay put instead of taking turns on top. */
  calm = false;

  constructor(private host: HTMLElement, private agents: BotAgent[]) {
    for (const a of agents) {
      const el = document.createElement('div');
      el.className = 'tag' + (a.isLead ? ' lead' : '');
      host.appendChild(el);
      this.tags.set(a.member.botId, { el, key: '', st: '', stale: false, line: '', words: '', x: -1, y: -1, w: 0, h: 0, vis: true, expanded: false, faded: false, hiddenAt: 0, boostUntil: 0 });
    }
  }

  /** Dim the tags of bots that do not match the filter. */
  setFaded(botId: string, faded: boolean) {
    const t = this.tags.get(botId);
    if (!t || t.faded === faded) return;
    t.faded = faded;
    t.el.classList.toggle('faded', faded);
  }

  private render(a: BotAgent, t: TagEl, expanded: boolean) {
    const m = a.member;
    // Compare fields directly so an unchanged tag costs no string building.
    const e = a.eff;
    // Ages tick by the minute, so the minute is part of what a tag shows.
    const now = officeNow();
    const min = Math.floor(now / 60000);
    if (t.key === String(min) && t.st === e.state && t.stale === e.stale && t.line === e.line && t.expanded === expanded && t.words === uiFlags.feed) return;
    t.key = String(min);
    t.st = e.state; t.stale = e.stale; t.line = e.line; t.words = uiFlags.feed;
    t.expanded = expanded;
    const f = freshOf(a, now);
    const known = feedKnown(uiFlags.feed, uiFlags.demo);
    // A simulated pose on a scenery bot is motion only. The tag keeps the archival look.
    const scenery = !!m.scenery;
    const showOp = known && !scenery && !a.isLead && f.kind !== 'quiet' && f.kind !== 'none' && f.kind !== 'unknown';
    t.el.dataset.state = showOp ? a.eff.state : 'idle';
    t.el.dataset.fresh = scenery || !known ? 'none' : f.kind;
    t.el.dataset.level = scenery ? '0' : String(f.level);
    t.el.dataset.stale = !scenery && a.eff.stale ? '1' : '0';
    t.el.classList.toggle('expanded', expanded);
    const fullName = expanded ? m.name : m.shortName; const name = expanded ? fullName : (fullName.length>22?fullName.slice(0,21).trimEnd()+'…':fullName); t.el.title = scenery ? `${m.name} · Scenery · archival` : m.name;
    let extra = '';
    // Phase 1.1: an unreadable time is unknown, so no waiting, blocked or error cue either.
    if (showOp && !expanded && f.kind !== 'unknown') {
      // Phase 1: words on desktop, a glyph on a phone (style.css), so no state is color only.
      if (e.state === 'waiting') extra = `<span class="waiting">waiting on you, ${esc(ageLabel(f.ageMs))}</span><span class="cue" aria-hidden="true">?</span>`;
      else if (e.state === 'blocked') extra = `<span class="blocked">${blockedOnName(a) ? `blocked on ${esc(blockedOnName(a)!)}` : 'blocked'}</span><span class="cue" aria-hidden="true">⊘</span>`;
      else if (e.state === 'error') extra = `<span class="cue" aria-hidden="true">!</span>`;
    }
    let html = `<span class="row"><span class="dot"></span><span>${esc(name)}</span>${extra}</span>`;
    if (expanded) {
      html += `<span class="more">${esc(m.title)}</span>`;
      html += `<span class="more about">${esc(m.about)}</span>`;
      html += `<span class="more">${esc(stateLabel(a))}</span>`;
      if (!scenery && a.eff.line) html += `<span class="more line">“${esc(a.eff.line)}”</span>`;
    }
    t.el.innerHTML = html;
    t.w = t.el.offsetWidth;
    t.h = t.el.offsetHeight;
  }

  // Reused every frame so placing tags never allocates.
  private items: { a: BotAgent; t: TagEl; x: number; y: number; pri: number; depth: number; ok: boolean }[] = [];
  private placed: TagEl[] = [];
  private order = (p: { pri: number; depth: number }, q: { pri: number; depth: number }) => q.pri - p.pri || p.depth - q.depth;

  update(camera: THREE.Camera, width: number, height: number, selected: string | null, now = performance.now()) {
    const fpShell = document.body.classList.contains('fp-on');
    const topSafe = fpShell ? 64 : width <= 640 ? 184 : 96;
    const bottomSafe = width <= 640 ? 112 : 68;
    const items = this.items;
    if (items.length !== this.agents.length) {
      items.length = 0;
      for (const a of this.agents) items.push({ a, t: this.tags.get(a.member.botId)!, x: 0, y: 0, pri: 0, depth: 0, ok: false });
    }
    for (const it of items) {
      const { a, t } = it;
      const expanded = this.hovered === a.member.botId;
      this.render(a, t, expanded);
      this.v.set(0, a.avatar.tagHeight + 0.14, 0);
      a.root.localToWorld(this.v);
      this.v.project(camera);
      it.ok = this.v.z < 1 && Math.abs(this.v.x) < 1.2 && Math.abs(this.v.y) < 1.2;
      // First-person (eye ~1.08): no own tag, nameplates fade beyond 9 units, never through-wall clutter.
      if (camera.position.y < 1.4) {
        const d = Math.hypot(a.root.position.x - camera.position.x, a.root.position.z - camera.position.z);
        // FP game shell: near nameplates only, fade with distance, never through glass walls.
        if (a.isLead || a.member.botId === 'marco' || d > 5.5) it.ok = false;
        const cz = camera.position.z, az = a.root.position.z;
        if ((cz - GLASS.z) * (az - GLASS.z) < 0) {
          const tHit = (GLASS.z - cz) / (az - cz);
          const xHit = camera.position.x + (a.root.position.x - camera.position.x) * tHit;
          const doors: [number, number][] = [[GLASS.doorX0, GLASS.doorX1], ...OFFICES.map((o): [number, number] => [o.doorX0, o.doorX1]), [KILLUA_OFFICE.doorX0, KILLUA_OFFICE.doorX1]];
          if (!doors.some(([lo, hi]) => xHit > lo && xHit < hi)) it.ok = false;
        }
        t.el.style.opacity = d > 3.5 ? String(Math.max(0, 1 - (d - 3.5) / 2)) : '';
      } else if (t.el.style.opacity) t.el.style.opacity = '';
      // Name labels never clip at a viewport edge or under top/bottom HUD lanes.
      it.x = Math.max(8, Math.min(Math.max(8, width - t.w - 8), Math.round((this.v.x * 0.5 + 0.5) * width - t.w / 2)));
      it.y = Math.max(topSafe, Math.min(Math.max(topSafe, height - t.h - bottomSafe), Math.round((-this.v.y * 0.5 + 0.5) * height - t.h)));
      const id = a.member.botId;
      const op = !a.member.scenery && !a.isLead;
      it.pri = expanded ? 4 : id === selected ? 3 : t.faded ? 0.5 : a.isLead ? 2.5 : op && a.eff.state === 'error' ? 2.4 : op && a.eff.state === 'waiting' ? 2.2 : op && a.eff.state === 'blocked' ? 2.1 : op && a.eff.state !== 'idle' ? 2 : 1;
      // No tag stays hidden for good: one that has been crowded out for a while takes a
      // turn on top for a few seconds, and whoever it bumps waits for its own turn.
      if (this.calm) { t.hiddenAt = 0; t.boostUntil = 0; }
      else if (!it.ok || t.faded || it.pri >= 3) t.hiddenAt = 0;
      else if (!t.vis && t.hiddenAt && now - t.hiddenAt > TURN_WAIT_MS && now >= t.boostUntil) t.boostUntil = now + TURN_HOLD_MS;
      if (!this.calm && now < t.boostUntil && it.ok && !t.faded && it.pri < 3) it.pri = 2.9;
      it.depth = this.v.z;
    }
    items.sort(this.order);
    // Phones: cap visible name bubbles. Marco, selected, hovered and problem
    // states win; the rest rotate in through the turn system instead of
    // covering the office. Tap a bot or open the bot list for any name.
    if (width <= 640) {
      let shown = 0;
      for (const it of items) {
        if (!it.ok) continue;
        const keep = it.pri >= 2.1 || it.a.isLead;
        if (!keep && shown >= 7) it.ok = false;
        else shown++;
      }
    }
    const placed = this.placed;
    placed.length = 0;
    for (const it of items) {
      const { t } = it;
      let vis = it.ok;
      let x = it.x, y = it.y;
      if (vis && it.pri < 4) {
        // Try the spot right above the head first, then a few small nudges. If every
        // option still touches a tag that matters more, hide this one (hover or tap
        // still shows it in full).
        vis = false;
        for (let k = 0; k < NUDGES.length; k++) {
          const cx = Math.max(8, Math.min(Math.max(8, width - t.w - 8), it.x + Math.round(NUDGES[k][0] * (t.w + MX))));
          const cy = Math.max(topSafe, Math.min(Math.max(topSafe, height - t.h - bottomSafe), it.y + Math.round(NUDGES[k][1] * (t.h + MY))));
          if (!this.hits(cx, cy, t.w, t.h)) { x = cx; y = cy; vis = true; break; }
        }
      }
      if (vis !== t.vis) { t.vis = vis; t.el.classList.toggle('hidden', !vis); }
      if (vis || !it.ok) t.hiddenAt = 0;
      else if (!t.hiddenAt) t.hiddenAt = now;
      if (x !== t.x || y !== t.y) {
        t.x = x; t.y = y;
        t.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      if (vis) placed.push(t);
    }
  }

  private hits(x: number, y: number, w: number, h: number): boolean {
    for (const r of this.placed) {
      if (x < r.x + r.w + MX && x + w + MX > r.x && y < r.y + r.h + MY && y + h + MY > r.y) return true;
    }
    return false;
  }

  /** The bot whose visible tag sits under a screen point (with some slack for fingers). */
  tagAt(px: number, py: number, slack = 0): string | null {
    for (const [id, t] of this.tags) {
      if (!t.vis) continue;
      if (px >= t.x - slack && px <= t.x + t.w + slack && py >= t.y - slack && py <= t.y + t.h + slack) return id;
    }
    return null;
  }
}

/** A crowded-out tag waits this long, then shows for TURN_HOLD_MS while another one waits. */
export const TURN_WAIT_MS = 6000, TURN_HOLD_MS = 5000;
/** Gap kept between tags, in px. */
const MX = 6, MY = 3;
/** Where a tag may move to dodge another one, in tag widths / heights. Small on purpose. */
const NUDGES: [number, number][] = [[0, 0], [0, -1], [-0.5, 0], [0.5, 0], [-0.5, -1], [0.5, -1]];

// ---------- card ----------

type TabId = 'role' | 'resp' | 'team' | 'skills' | 'about' | 'projects';
const TABS: { id: TabId; label: string }[] = [
  { id: 'role', label: 'Role' }, { id: 'resp', label: 'Responsibilities' }, { id: 'team', label: 'Team' }, { id: 'skills', label: 'Skills' },
];
const ME_TABS: { id: TabId; label: string }[] = [
  { id: 'about', label: 'About me' }, { id: 'projects', label: 'Projects' }, { id: 'team', label: 'Team' },
];

/**
 * Chibi portrait matching the 3D face (3.6.1): round skin head, large
 * gradient irises low on the face, lash lines, brows, blush, small mouth,
 * and the bot's hair clumps, drawn as inline SVG from the same face spec
 * the office uses (scene/faces.ts). Original drawing per character.
 */
export function portrait(m: TeamMember, skin: string, hair: string, hair2: string) {
  const spec = FACES[m.key] ?? DEFAULT_FACE;
  const gid = `iris-${m.key}`;
  const eye = (cx: number, side: 1 | -1) => {
    const droop = spec.eyes === 'sleepy' ? 3.4 : spec.eyes === 'gentle' ? 1.2 : 0;
    const top = 40 + droop;
    return `<path d="M ${cx - 6} 49 Q ${cx} ${top - 3} ${cx + 6} 46 Q ${cx + 3} 56 ${cx} 56.5 Q ${cx - 4} 56 ${cx - 6} 49 Z" fill="#fffaf2"/>
      <ellipse cx="${cx}" cy="49" rx="4.4" ry="${6.6 - droop * 0.5}" fill="url(#${gid})"/>
      <ellipse cx="${cx}" cy="49" rx="1.7" ry="3.2" fill="#140b06"/>
      <circle cx="${cx - 1.6}" cy="45.6" r="1.7" fill="#fff"/><circle cx="${cx + 1.9}" cy="52.6" r="0.9" fill="#fff"/>
      <path d="M ${cx - 6} 49 Q ${cx} ${top - 3.4} ${cx + side * 7.4} ${45 - (spec.eyes === 'sharp' || spec.eyes === 'determined' ? 2 : 0)}" fill="none" stroke="#241611" stroke-width="${2.1 * (spec.lash ?? 1)}" stroke-linecap="round"/>
      <path d="M ${cx - 5.4} ${36.5 + spec.brow * 1.6} Q ${cx} 33.6 ${cx + 5.6} ${35.6 - spec.brow}" fill="none" stroke="${hair}" stroke-width="${1.9 * (spec.browThick ?? 1)}" stroke-linecap="round"/>`;
  };
  const mouth = spec.mouth === 'open' || spec.mouth === 'grin'
    ? `<path d="M 39 62 Q 44 69.5 49 62 Q 44 64.6 39 62 Z" fill="#7a2e2a"/><ellipse cx="44" cy="65.4" rx="2.6" ry="1.5" fill="#e88a92"/>${spec.mouth === 'grin' ? '<rect x="40" y="61.6" width="8" height="1.8" fill="#fffaf2"/>' : ''}`
    : spec.mouth === 'flat' ? '<path d="M 41 63.5 L 47 63.5" stroke="#8a4a3a" stroke-width="1.7" stroke-linecap="round"/>'
    : spec.mouth === 'smirk' ? '<path d="M 40 63 Q 45 65.6 48.6 60.8" fill="none" stroke="#8a4a3a" stroke-width="1.7" stroke-linecap="round"/>'
    : spec.mouth === 'cat' ? '<path d="M 38.6 61.8 Q 41.4 65 44 62 Q 46.6 65 49.4 61.8" fill="none" stroke="#8a4a3a" stroke-width="1.7" stroke-linecap="round"/>'
    : '<path d="M 40 62 Q 44 66.4 48 62" fill="none" stroke="#8a4a3a" stroke-width="1.7" stroke-linecap="round"/>';
  const blush = spec.blush > 0.02
    ? `<ellipse cx="28.5" cy="56" rx="5.4" ry="2.8" fill="#f48282" opacity="${0.62 * spec.blush}"/><ellipse cx="59.5" cy="56" rx="5.4" ry="2.8" fill="#f48282" opacity="${0.62 * spec.blush}"/>` : '';
  const freckles = spec.freckles
    ? '<g fill="#96603a" opacity="0.55"><circle cx="34" cy="55" r="0.8"/><circle cx="37.4" cy="56.4" r="0.8"/><circle cx="50.6" cy="56.4" r="0.8"/><circle cx="54" cy="55" r="0.8"/></g>' : '';
  // Hair drawn from the same per-character spec as the 3D mesh (hair.ts),
  // so the card silhouette matches the office: fringe shape and length,
  // part, side/back length, spikes, tails, asymmetry, accessory.
  const hs = HAIR_SPECS[m.key] ?? DEFAULT_HAIR;
  const seed = [...m.key].reduce((a, c) => a + c.charCodeAt(0), 0);
  const hash = (i: number) => { const v = Math.sin(seed * 1.7 + i * 47.3) * 43758.5453; return v - Math.floor(v); };
  const backY = 40 + hs.back * 26;
  const back = hs.back > 0.45
    ? `<path d="M 18 36 Q 15 ${backY} 24 ${backY + 6} L 64 ${backY + 6} Q 73 ${backY} 70 36 Q 44 ${16 - hs.vol[1] * 4} 18 36 Z" fill="${hair}"/><path d="M 21 ${backY - 4} L 67 ${backY - 4} L 64 ${backY + 6} L 24 ${backY + 6} Z" fill="${hair2}"/>` : '';
  const tailY = 34 + hs.tailLen * 30;
  const tails = hs.tail === 'twin'
    ? `<path d="M 19 28 Q 7 50 12 ${tailY} L 21 ${tailY - 3} Q 19 48 24 32 Z" fill="${hair}"/><path d="M 69 28 Q 81 50 76 ${tailY} L 67 ${tailY - 3} Q 69 48 64 32 Z" fill="${hair}"/><path d="M 12 ${tailY - 8} L 21 ${tailY - 11} L 21 ${tailY - 3} L 12 ${tailY} Z M 76 ${tailY - 8} L 67 ${tailY - 11} L 67 ${tailY - 3} L 76 ${tailY} Z" fill="${hair2}"/>`
    : hs.tail === 'braids'
    ? [0, 1, 2, 3].map((i) => `<circle cx="${i % 2 ? 15 : 19}" cy="${36 + i * hs.tailLen * 9}" r="5.2" fill="${i === 3 ? hair2 : hair}"/><circle cx="${i % 2 ? 73 : 69}" cy="${36 + i * hs.tailLen * 9}" r="5.2" fill="${i === 3 ? hair2 : hair}"/>`).join('')
    : hs.tail === 'pony' ? `<circle cx="44" cy="${15 - hs.vol[1] * 3}" r="7" fill="${hair}"/>` : '';
  // fringe: seven clump points across the forehead, lengths by fringe type
  const fringePts = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    let len = 1;
    if (hs.fringe === 'jagged') len = 0.72 + 0.55 * hash(i);
    else if (hs.fringe === 'curtain') len = 0.45 + 0.85 * Math.abs(2 * t - 1);
    else if (hs.fringe === 'swept') len = 0.55 + 0.95 * (hs.part >= 0 ? t : 1 - t);
    else if (hs.fringe === 'mshape') len = 0.75 + 0.45 * Math.cos((t - 0.5) * 12.566);
    else if (hs.fringe === 'longpoints') len = 1.25 - 0.55 * Math.abs(2 * t - 1);
    else if (hs.fringe === 'none') len = 0;
    const x = 22 + i * 7.3 + hs.part * 3;
    const y = 27 + len * hs.fringeLen * 13;
    return `L ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 3.6).toFixed(1)} ${(27 + len * hs.fringeLen * 4).toFixed(1)}`;
  }).join(' ');
  const crownY = 21 - hs.vol[1] * 7;
  const fringe = `<path d="M 18 40 Q ${18 - hs.vol[0] * 2} ${crownY} 44 ${crownY - 1} Q ${70 + hs.vol[0] * 2} ${crownY} 70 40 ${fringePts} Z" fill="${hair}"/>`;
  const sideL = 40 + hs.side * (1 + hs.asym) * 22, sideR = 40 + hs.side * (1 - hs.asym) * 22;
  const sides = hs.side > 0.4
    ? `<path d="M 19 32 Q 15 ${(32 + sideL) / 2} 20 ${sideL} L 25 ${sideL - 5} Q 23 44 24 33 Z" fill="${hair}"/><path d="M 69 32 Q 73 ${(32 + sideR) / 2} 68 ${sideR} L 63 ${sideR - 5} Q 65 44 64 33 Z" fill="${hair}"/>` : '';
  const spikePts = Array.from({ length: hs.spikes }, (_, i) => {
    const t = hs.spikes === 1 ? 0.5 : i / (hs.spikes - 1);
    const x = 24 + t * 40;
    const h = (0.75 + 0.5 * hash(i + 20)) * hs.spikeLen * 15;
    const lean = hs.spikeDir * 6 + (t - 0.5) * 10;
    return `<path d="M ${x - 5} 24 L ${(x + lean).toFixed(1)} ${(24 - h).toFixed(1)} L ${x + 5} 24 Z" fill="${hair}"/><path d="M ${(x + lean * 0.7).toFixed(1)} ${(24 - h * 0.72).toFixed(1)} L ${(x + lean).toFixed(1)} ${(24 - h).toFixed(1)} L ${(x + 3).toFixed(1)} ${(24 - h * 0.6).toFixed(1)} Z" fill="${hair2}"/>`;
  }).join('');
  const accessory = hs.accessory === 'ornaments'
    ? '<g fill="#e3b83c"><path d="M20 30 L8 18 L24 20 Z"/><path d="M68 30 L80 18 L64 20 Z"/><circle cx="19" cy="38" r="4" fill="none" stroke="#e3b83c" stroke-width="2.4"/><circle cx="69" cy="38" r="4" fill="none" stroke="#e3b83c" stroke-width="2.4"/><ellipse cx="44" cy="17" rx="3" ry="4.4"/></g>'
    : hs.accessory === 'band' ? '<rect x="17" y="41" width="54" height="13" rx="6" fill="#24232a"/>'
    : hs.accessory === 'glasses' ? '<g fill="none" stroke="#2a2421" stroke-width="1.8"><circle cx="35" cy="49" r="8.6"/><circle cx="53" cy="49" r="8.6"/><path d="M 43.6 47 L 44.4 47 M 26.4 46 L 20 43 M 61.6 46 L 68 43"/></g>'
    : hs.accessory === 'headband' ? '<path d="M 19 34 Q 44 12 69 34" fill="none" stroke="#8a6a4a" stroke-width="4.5"/>'
    : hs.accessory === 'clip' ? '<path d="M 60 24 L 68 14 L 70 26 Z" fill="#f2c94c"/><circle cx="65" cy="27" r="3" fill="#f2c94c"/>'
    : '';
  return `<div class="portrait" aria-hidden="true"><svg viewBox="0 0 88 88" width="88" height="88" role="presentation">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${spec.iris[0]}"/><stop offset="0.45" stop-color="${spec.iris[1]}"/><stop offset="1" stop-color="${spec.iris[2]}"/>
    </linearGradient></defs>
    ${back}${tails}
    <path d="M 26 88 Q 28 74 44 73 Q 60 74 62 88 Z" fill="${COLORS[m.color]}"/>
    <circle cx="20.5" cy="47" r="4.4" fill="${skin}"/><circle cx="67.5" cy="47" r="4.4" fill="${skin}"/>
    <ellipse cx="44" cy="43" rx="24.5" ry="23.5" fill="${skin}"/>
    ${blush}${freckles}${eye(35, -1)}${eye(53, 1)}
    <path d="M 45.2 56.5 Q 43.8 58.6 45.4 59.4" fill="none" stroke="#96603a" stroke-width="1.3" stroke-linecap="round" opacity="0.6"/>
    ${mouth}${fringe}${sides}${spikePts}${accessory}
  </svg></div>`;
}

/** Apply portrait and team swatch colors via CSSOM so strict style-src 'self' needs no unsafe-inline. */
function applyCardStyles(root: HTMLElement) {
  const p = root.querySelector<HTMLElement>('.portrait');
  if (p) {
    for (const k of ['skin', 'hair', 'hair2', 'shirt'] as const) {
      const v = p.dataset[k];
      if (v) p.style.setProperty(`--${k}`, v);
    }
  }
  for (const sw of root.querySelectorAll<HTMLElement>('.sw[data-sw]')) sw.style.background = sw.dataset.sw!;
}

/**
 * The profile card. Left column: who the bot is and its live status. Right: four tabs
 * (Role, Responsibilities, Team, Skills). Keyboard: left and right switch tabs, up and
 * down move through the items in a tab, Esc closes. Tab and Shift+Tab stay inside.
 * Status updates patch the left column in place, so the open tab and focus never jump.
 */
export class Card {
  botId: string | null = null;
  private typing: ReturnType<typeof setInterval> | null = null;
  private shownKey = '';
  private builtFor = '';
  private tab: TabId = 'role';
  private returnFocus: HTMLElement | null = null;
  /** Return true when something on top (a panel) should get Esc first. */
  escGuard: () => boolean = () => false;
  /** Set by main: open another bot's card and fly the camera to it. */
  onJump: (botId: string) => void = () => undefined;
  /** Set by main: Iggy's sample chat opens the in-world conversation. */
  onOpenChat: (botId: string) => void = () => undefined;

  constructor(private el: HTMLElement, private onClose: () => void) {
    el.setAttribute('role', 'dialog');
    el.removeAttribute('aria-live');
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest?.('[data-close]')) { this.close(); return; }
      if (t.closest?.('[data-open-chat]') && this.botId) { this.onOpenChat(this.botId); return; }
      const tab = t.closest<HTMLElement>('[role=tab]');
      if (tab) { this.select(tab.dataset.tab as TabId, true); return; }
      const jump = t.closest<HTMLElement>('[data-jump]');
      if (jump) this.onJump(jump.dataset.jump!);
    });
    el.addEventListener('keydown', (e) => this.keys(e));
    window.addEventListener('keydown', (e) => {
      if (!this.botId || e.defaultPrevented || this.el.contains(document.activeElement)) return;
      if (e.key === 'Escape' && !this.escGuard()) this.close();
      // arrows work while the card is open even before it has focus, unless typing somewhere
      const typing = (document.activeElement as HTMLElement | null)?.closest('input, textarea, select');
      if (!typing && !this.escGuard() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); this.step(e.key === 'ArrowRight' ? 1 : -1); }
    });
  }

  private tabs(): { id: TabId; label: string }[] { return this.el.classList.contains('me') ? ME_TABS : TABS; }

  private step(dir: number) {
    const list = this.tabs();
    const i = list.findIndex((t) => t.id === this.tab);
    this.select(list[(i + dir + list.length) % list.length].id, true);
  }

  private select(id: TabId, focusTab: boolean) {
    this.tab = id;
    for (const t of this.el.querySelectorAll<HTMLElement>('[role=tab]')) {
      const on = t.dataset.tab === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focusTab) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    }
    for (const p of this.el.querySelectorAll<HTMLElement>('[role=tabpanel]')) p.hidden = p.dataset.tab !== id;
  }

  private keys(e: KeyboardEvent) {
    if (e.key === 'Escape') { if (!this.escGuard()) { e.stopPropagation(); this.close(); } return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); this.step(e.key === 'ArrowRight' ? 1 : -1); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const panel = this.el.querySelector<HTMLElement>('[role=tabpanel]:not([hidden])');
      const items = panel ? [...panel.querySelectorAll<HTMLElement>('[data-item]')] : [];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = i < 0 ? (e.key === 'ArrowDown' ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
      items[next].focus();
      items[next].scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'Tab') {
      // focus trap: Tab and Shift+Tab cycle inside the card
      const f = [...this.el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]')].filter((x) => x.tabIndex >= 0 && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  open(a: BotAgent, focus = false) {
    if (!this.botId && document.activeElement instanceof HTMLElement && !this.el.contains(document.activeElement)) this.returnFocus = document.activeElement;
    if (this.botId !== a.member.botId) this.tab = a.isLead ? 'about' : 'role';
    this.botId = a.member.botId;
    this.shownKey = '';
    this.builtFor = '';
    this.refresh(a);
    this.el.hidden = false;
    if (focus) this.el.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true });
  }

  close() {
    this.botId = null;
    this.builtFor = '';
    this.el.hidden = true;
    if (this.typing) clearInterval(this.typing);
    this.typing = null;
    this.onClose();
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }

  /** Builds the card once per bot; later calls only patch the live status. */
  refresh(a: BotAgent) {
    if (a.member.botId !== this.botId) return;
    if (a.isLead) { this.aboutMe(a); return; }
    const m: TeamMember = a.member;
    if (this.builtFor !== m.botId) this.build(a);
    const withChip = gatherChip(a);
    const key = [a.eff.state, a.eff.stale, a.eff.line, a.eff.updatedAt, Math.floor(officeNow() / 30000), withChip, uiFlags.feed].join('|');
    if (key === this.shownKey) return;
    const lineChanged = this.shownKey.split('|')[2] !== a.eff.line || this.shownKey === '';
    this.shownKey = key;
    this.el.setAttribute('aria-label', `${m.name}, ${stateLabel(a)}`);
    const known = feedKnown(uiFlags.feed, uiFlags.demo);
    const f = freshOf(a);
    const timeOk = f.kind !== 'unknown';
    const scenery = !!a.member.scenery;
    const waiting = known && timeOk && !scenery && a.eff.state === 'waiting';
    const dot = dotOf(a);
    const q = <T extends HTMLElement>(sel: string) => this.el.querySelector<T>(sel)!;
    const lastSeenChip = !scenery && known && (f.kind === 'quiet' || f.kind === 'stale') && validTs(a.eff.updatedAt) ? `<span class="chip">Last seen ${esc(agoLabel(f.ageMs))}</span>` : '';
    const statusText = f.kind === 'quiet' ? 'No recent update' : stateLabel(a);
    q('[data-status]').innerHTML = `<span class="chip status"><span class="dot s-${dot}"></span>${esc(statusText)}</span>${lastSeenChip}${withChip ? `<span class="chip">${esc(withChip)}</span>` : ''}`;
    const ct = cardText({ feed: uiFlags.feed, demo: uiFlags.demo, updatedAt: a.eff.updatedAt, line: a.eff.line, now: officeNow(), scenery: !!a.member.scenery });
    q('[data-updated]').textContent = ct.updated;
    const blocked = known && timeOk && !scenery && a.eff.state === 'blocked';
    const blockedOn = blocked ? blockedOnName(a) : null;
    const staleNote = !scenery && known && f.kind === 'stale'
      ? '<p class="ask info">Marked Working with no check-in for 2+ hours.</p>'
      : !scenery && known && f.kind === 'quiet'
        ? '<p class="ask info">No recent update (Working bots move here after 24 hours without a check-in).</p>'
        : scenery
          ? '<p class="ask info">Background character for the 3D office that does not push live status.</p>'
          : '';
    q('[data-ask]').innerHTML = waiting
      ? `<p class="ask${f.level === 2 ? ' red' : ''}"><span class="qmark" aria-hidden="true">?</span>Waiting on you for ${esc(ageLabel(f.ageMs))}—open chat to approve or reply.</p>`
      : blocked ? `<p class="ask blocked"><span class="qmark" aria-hidden="true">⊘</span>Blocked${blockedOn ? ` on ${esc(blockedOn)}` : ' on another bot'}, not on you.</p>` : staleNote;
    const sp = q('[data-speech]');
    sp.classList.toggle('empty', !a.eff.line);
    // The note is the bot's real line, nothing else (cardText in status-view.ts). Phase 1.1:
    // no made-up activity; where an idle bot happens to stand is scenery, not a status.
    const text = ct.note;
    if (this.typing) clearInterval(this.typing);
    this.typing = null;
    if (!lineChanged || reduceMotion()) { sp.textContent = text; return; }
    let i = 0;
    sp.textContent = '';
    this.typing = setInterval(() => {
      i++;
      sp.textContent = text.slice(0, i);
      if (i >= text.length && this.typing) { clearInterval(this.typing); this.typing = null; }
    }, 22);
  }

  private shell(left: string, tabs: { id: TabId; label: string }[], panels: Record<string, string>, label: string) {
    const id = (t: TabId) => `card-${t}`;
    return `
      <button class="close x" type="button" data-close aria-label="Close">×</button>
      <div class="card-grid">
        <div class="card-left top">${left}</div>
        <div class="card-right">
          <div class="tabs" role="tablist" aria-label="${esc(label)}">
            ${tabs.map((t) => `<button type="button" role="tab" id="${id(t.id)}-tab" aria-controls="${id(t.id)}" data-tab="${t.id}" aria-selected="false" tabindex="-1">${esc(t.label)}</button>`).join('')}
          </div>
          ${tabs.map((t) => `<div class="tabpanel" role="tabpanel" id="${id(t.id)}" aria-labelledby="${id(t.id)}-tab" data-tab="${t.id}" hidden>${panels[t.id]}</div>`).join('')}
        </div>
      </div>
      <div class="hints" aria-hidden="true"><span><kbd>←</kbd><kbd>→</kbd>Section</span><span><kbd>↑</kbd><kbd>↓</kbd>Select</span><span><kbd>Esc</kbd>Close</span></div>
      <button class="close-bottom" type="button" data-close>Close</button>`;
  }

  private person(o: TeamMember) {
    return `<li><button type="button" class="person" data-item data-jump="${esc(o.botId)}"><span class="sw" data-sw="${COLORS[o.color]}"></span><span class="pn">${esc(o.name)}</span><span class="pt">${esc(o.title)}</span></button></li>`;
  }

  private teamPanel(m: TeamMember) {
    const boss = m.reportsTo ? byKey(m.reportsTo) : null;
    const reports = directReports(m);
    const peers = collaborators(m).filter((o) => o.key !== m.reportsTo && o.reportsTo !== m.key);
    const group = (title: string, list: TeamMember[], empty: string) =>
      `<h3>${esc(title)}</h3>${list.length ? `<ul class="people">${list.map((o) => this.person(o)).join('')}</ul>` : `<p class="empty-note" data-item tabindex="-1">${esc(empty)}</p>`}`;
    // Phase 1: dotted lines (Clip Bot to Gojo). Shown here and on the card, never drawn as a second line.
    const dotted = m.dottedTo ? byKey(m.dottedTo) : null;
    const dottedIn = TEAM.filter((o) => o.dottedTo === m.key);
    return (m.lead ? '' : group('Reports to', boss ? [boss] : [], 'Not set in its profile'))
      + (dotted ? group('Dotted line to', [dotted], '') : '')
      + group('Works with', peers.filter((o) => o.key !== m.dottedTo && o.dottedTo !== m.key), 'Nobody named yet')
      + group('Direct reports', reports, 'None')
      + (dottedIn.length ? group('Dotted-line reports', dottedIn, '') : '');
  }

  private build(a: BotAgent) {
    const m = a.member;
    this.builtFor = m.botId;
    this.el.classList.remove('me');
    const c = a.avatar.colors;
    const boss = m.reportsTo ? byKey(m.reportsTo) : null;
    const dotted = m.dottedTo ? byKey(m.dottedTo) : null;
    const sub = [m.subtitle, m.department, boss ? `Reports to ${boss.shortName}` : 'Reporting line not set', dotted ? `Dotted line to ${dotted.shortName}` : ''].filter(Boolean).join(' · ');
    // A deep link into the Grok Bot app. There is no approve button here on purpose: the
    // bots never read approvals from this site, so a button would only pretend.
    const href = `grokbot://app/v1/agent?id=${encodeURIComponent(m.botId)}`;
    // Iggy is present in the sample office, so his Open chat is enabled and
    // starts the labeled sample conversation in-world. Other demo bots have
    // no real chat behind the preview, so theirs stays honestly disabled.
    const chat = uiFlags.demo && m.key === 'iggy'
      ? `<button class="btn" type="button" data-open-chat aria-label="Open sample chat with Iggy">Open chat</button>`
      : uiFlags.demo
        ? `<span class="btn secondary" aria-disabled="true">Open chat (off in the demo)</span>`
        : `<a class="btn" href="${href}">Open chat</a>`;
    const left = `
      ${portrait(m, '#' + c.skin.getHexString(), '#' + c.hair.getHexString(), '#' + c.hair2.getHexString())}
      <h2 id="card-name">${esc(m.name)}</h2>
      ${m.from ? `<div class="from">${esc(m.shortName)}, from ${esc(m.from)}</div>` : ''}
      <div class="title">${esc(m.formal ?? m.title)}</div>
      <div class="sub">${esc(sub)}</div>
      <p class="about">${esc(m.about)}</p>
      <div class="meta" data-status></div>
      <div class="updated" data-updated></div>
      <div data-ask></div>
      <div class="speech" data-speech></div>
      <div class="actions">${chat}</div>`;
    const panels = {
      role: `<p class="role-text" data-item tabindex="-1">${esc(m.role || COMING_SOON)}</p><dl class="facts"><dt>Desk</dt><dd>${esc(m.desk)}</dd><dt>Pronouns</dt><dd>${esc(m.pronouns === 'they' ? 'they/them' : m.pronouns === 'she' ? 'she/her' : 'he/him')}</dd></dl>`,
      resp: m.responsibilities.length ? `<ol class="resp">${m.responsibilities.map((r) => `<li data-item tabindex="-1">${esc(r)}</li>`).join('')}</ol>` : `<p class="empty-note">${COMING_SOON}</p>`,
      team: this.teamPanel(m),
      skills: m.skills.length ? `<ul class="skills">${m.skills.map((k) => `<li data-item tabindex="-1"><span class="sk">${esc(k.name)}</span><span class="uf">Used for: ${esc(k.usedFor)}</span></li>`).join('')}</ul>` : `<p class="empty-note">${COMING_SOON}</p>`,
    };
    this.el.innerHTML = this.shell(left, TABS, panels, `${m.name} profile`);
    applyCardStyles(this.el);
    this.el.setAttribute('aria-labelledby', 'card-name');
    this.select(this.tab, false);
  }

  /** Marco's own card: the About Me, in the same layout. All the words live in copy.ts. */
  private aboutMe(a: BotAgent) {
    if (this.builtFor === 'me') return;
    this.builtFor = 'me';
    this.el.classList.add('me');
    const m = a.member;
    const c = a.avatar.colors;
    const chips = ABOUT_ME.projects.map((p) => p.url
      ? `<li><a class="chip pj" data-item href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)}<span aria-hidden="true">↗</span></a></li>`
      : `<li><span class="chip pj" data-item tabindex="-1">${esc(p.name)}${p.note ? `<em>${esc(p.note)}</em>` : ''}</span></li>`).join('');
    const left = `
      ${portrait(m, '#' + c.skin.getHexString(), '#' + c.hair.getHexString(), '#' + c.hair2.getHexString())}
      <div class="eyebrow">About me</div>
      <h2 id="card-name">${esc(ABOUT_ME.name)}</h2>
      <div class="title">${esc(m.title)}</div>
      <div class="sub">Founder, ${esc(WORDMARK)} · Final say on every bot</div>
      <p class="headline">${esc(ABOUT_ME.headline)}</p>
      <div class="meta"><span class="chip status"><span class="dot s-lead"></span>In charge</span></div>`;
    const panels = {
      about: `<ul class="lines">${ABOUT_ME.lines.map((l) => `<li data-item tabindex="-1">${esc(l)}</li>`).join('')}</ul>`,
      projects: `<ul class="projects">${chips}</ul>`,
      team: this.teamPanel(m),
    };
    this.el.innerHTML = this.shell(left, ME_TABS, panels, 'About Marco');
    applyCardStyles(this.el);
    this.el.setAttribute('aria-labelledby', 'card-name');
    this.el.setAttribute('aria-label', `About ${ABOUT_ME.name}`);
    this.select(this.tab, false);
  }
}

/** 1.5.0: a chip for a meeting or handoff the bot really pushed (via the `with` field). */
function gatherChip(a: BotAgent): string {
  if (a.member.scenery || a.isLead) return '';
  const g = a.gatherPlan;
  const w = a.eff.with;
  if (!g || !w) return '';
  const name = (id: string) => TEAM.find((m) => m.botId === id)?.shortName ?? 'a teammate';
  if (g.kind === 'meeting') return `In a meeting with ${w.ids.map(name).join(', ')}`;
  return `Handing off to ${name(g.host)}`;
}
