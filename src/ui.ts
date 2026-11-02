import * as THREE from 'three';
import { TEAM, COLORS, COMING_SOON, byKey, directReports, collaborators, type TeamMember } from './team';
import type { BotAgent } from './scene/agents';
import { formatET } from './scene/textures';
import { ABOUT_ME } from './copy';
import { classify, ageLabel, agoLabel, type Freshness } from './freshness';
import { etMidnight } from './time';

/**
 * Set by main: the demo has no real chats to open. feed (Phase 1): 'loading' until the
 * first poll answers, 'down' when the first poll failed (nothing is known yet, so no bot
 * is shown as idle), 'ok' once a snapshot arrived.
 */
export const uiFlags: { demo: boolean; feed: 'loading' | 'down' | 'ok' } = { demo: false, feed: 'loading' };

// classify() wants midnight ET for "today"; that only changes once a day, so cache it.
let dayKey = 0, dayStartMs = 0;
function dayStart(now: number) {
  const k = Math.floor(now / 3600000);
  if (k !== dayKey) { dayKey = k; dayStartMs = etMidnight(now); }
  return dayStartMs;
}

/** Phase 1: what this bot's status means right now (see src/freshness.ts). */
export function freshOf(a: BotAgent, now = Date.now()): Freshness {
  return classify(a.eff, now, dayStart(now));
}

const shortOf = (id: string) => TEAM.find((m) => m.botId === id)?.shortName ?? 'a teammate';
/** Who a blocked bot is blocked on, from its blockedOn field. */
export function blockedOnName(a: BotAgent): string | null {
  const w = a.eff.with;
  return w && w.mode === 'blocked' && w.ids[0] ? shortOf(w.ids[0]) : null;
}
export const reduceMotion = () => document.documentElement.dataset.reduceMotion === '1';

const STATE_COLOR: Record<string, string> = {
  working: 'var(--s-working)', waiting: 'var(--s-waiting)', blocked: 'var(--s-blocked)', error: 'var(--s-error)', done: 'var(--s-done)', idle: 'var(--s-idle)',
};

/** Phase 1: the dot class for a bot, by what its status means now. */
export function dotOf(a: BotAgent, now = Date.now()): string {
  if (uiFlags.feed !== 'ok' && !uiFlags.demo) return 'none';
  const k = freshOf(a, now).kind;
  return k === 'none' || k === 'quiet' ? 'none' : k === 'history' ? 'idle' : k === 'stale' ? 'working' : a.eff.state;
}

/** The plain status words. Ages ride along on waiting, error, done and blocked. */
export function stateLabel(a: BotAgent, now = Date.now()) {
  if (uiFlags.feed === 'down') return 'Not loaded yet';
  if (uiFlags.feed === 'loading' && !uiFlags.demo) return 'Loading';
  const f = freshOf(a, now);
  switch (f.kind) {
    case 'none': return 'No update yet';
    case 'quiet': return 'No recent update';
    case 'stale': return 'Working (no update in 2+ hr)';
    case 'working': return 'Working';
    case 'waiting': return `Waiting on Marco for ${ageLabel(f.ageMs)}`;
    case 'blocked': { const on = blockedOnName(a); return `Blocked on ${on ?? 'a teammate'}${f.ageMs! >= 60000 ? ` for ${ageLabel(f.ageMs)}` : ''}`; }
    case 'error': return `Hit a problem${f.ageMs! >= 60000 ? `, ${agoLabel(f.ageMs)}` : ''}`;
    case 'done': return `Done${f.ageMs! >= 60000 ? `, ${agoLabel(f.ageMs)}` : ', just now'}`;
    case 'history': return 'Done before today';
    default: return 'Idle';
  }
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function relTime(ms: number | null, now = Date.now()) {
  if (!ms) return 'No update yet';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.round(h / 24)} days ago`;
}

// ---------- tags ----------

interface TagEl { el: HTMLDivElement; key: string; st: string; stale: boolean; line: string; words: string; x: number; y: number; w: number; h: number; vis: boolean; expanded: boolean; faded: boolean; hiddenAt: number; boostUntil: number }

export class Tags {
  private tags = new Map<string, TagEl>();
  private v = new THREE.Vector3();
  hovered: string | null = null;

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
    const min = Math.floor(Date.now() / 60000);
    if (t.key === String(min) && t.st === e.state && t.stale === e.stale && t.line === e.line && t.expanded === expanded && t.words === uiFlags.feed) return;
    const now = Date.now();
    t.key = String(min);
    t.st = e.state; t.stale = e.stale; t.line = e.line; t.words = uiFlags.feed;
    t.expanded = expanded;
    const f = freshOf(a, now);
    const known = uiFlags.feed === 'ok' || uiFlags.demo;
    t.el.dataset.state = known && !a.isLead && f.kind !== 'quiet' && f.kind !== 'none' ? a.eff.state : 'idle';
    t.el.dataset.fresh = known ? f.kind : 'none';
    t.el.dataset.level = String(f.level);
    t.el.dataset.stale = a.eff.stale ? '1' : '0';
    t.el.classList.toggle('expanded', expanded);
    const name = expanded ? m.name : m.shortName;
    let extra = '';
    if (known && !expanded && !a.isLead) {
      // Phase 1: words on desktop, a glyph on a phone (style.css), so no state is color only.
      if (e.state === 'waiting') extra = `<span class="waiting">waiting on Marco, ${esc(ageLabel(f.ageMs))}</span><span class="cue" aria-hidden="true">?</span>`;
      else if (e.state === 'blocked') extra = `<span class="blocked">blocked on ${esc(blockedOnName(a) ?? 'a teammate')}</span><span class="cue" aria-hidden="true">⊘</span>`;
      else if (e.state === 'error') extra = `<span class="cue" aria-hidden="true">!</span>`;
    }
    let html = `<span class="row"><span class="dot"></span><span>${esc(name)}</span>${extra}</span>`;
    if (expanded) {
      html += `<span class="more">${esc(m.title)}</span>`;
      html += `<span class="more about">${esc(m.about)}</span>`;
      html += `<span class="more">${esc(stateLabel(a))}</span>`;
      if (a.eff.line) html += `<span class="more line">“${esc(a.eff.line)}”</span>`;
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
      it.x = Math.round((this.v.x * 0.5 + 0.5) * width - t.w / 2);
      it.y = Math.round((-this.v.y * 0.5 + 0.5) * height - t.h);
      const id = a.member.botId;
      it.pri = expanded ? 4 : id === selected ? 3 : t.faded ? 0.5 : a.isLead ? 2.5 : a.eff.state === 'error' ? 2.4 : a.eff.state === 'waiting' ? 2.2 : a.eff.state === 'blocked' ? 2.1 : a.eff.state !== 'idle' ? 2 : 1;
      // No tag stays hidden for good: one that has been crowded out for a while takes a
      // turn on top for a few seconds, and whoever it bumps waits for its own turn.
      if (!it.ok || t.faded || it.pri >= 3) t.hiddenAt = 0;
      else if (!t.vis && t.hiddenAt && now - t.hiddenAt > TURN_WAIT_MS && now >= t.boostUntil) t.boostUntil = now + TURN_HOLD_MS;
      if (now < t.boostUntil && it.ok && !t.faded && it.pri < 3) it.pri = 2.9;
      it.depth = this.v.z;
    }
    items.sort(this.order);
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
          const cx = it.x + Math.round(NUDGES[k][0] * (t.w + MX)), cy = it.y + Math.round(NUDGES[k][1] * (t.h + MY));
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

/** A small voxel face in CSS that matches the bot's 3D look (hair, skin, shirt). */
function portrait(m: TeamMember, skin: string, hair: string, hair2: string) {
  const pieces = new Set(m.look?.pieces ?? ['short']);
  const has = (p: string) => pieces.has(p as never);
  const parts = [
    has('long') ? '<i class="pv-long"></i>' : '',
    has('twin') ? '<i class="pv-twin l"></i><i class="pv-twin r"></i>' : '',
    has('pony') ? '<i class="pv-pony"></i>' : '',
    '<i class="pv-shirt"></i><i class="pv-head"></i><i class="pv-eye l"></i><i class="pv-eye r"></i><i class="pv-cap"></i>',
    has('sides') || has('bob') ? `<i class="pv-side l${has('bob') ? ' bob' : ''}"></i><i class="pv-side r${has('bob') ? ' bob' : ''}"></i>` : '',
    has('bangs') ? '<i class="pv-bangs"></i>' : '',
    has('spiky') ? '<i class="pv-spike a"></i><i class="pv-spike b"></i><i class="pv-spike c"></i>' : '',
    has('band') ? '<i class="pv-band"></i>' : '',
    has('glasses') ? '<i class="pv-glasses"></i>' : '',
  ].join('');
  return `<div class="portrait" aria-hidden="true" style="--skin:${skin};--hair:${hair};--hair2:${hair2};--shirt:${COLORS[m.color]}">${parts}</div>`;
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

  constructor(private el: HTMLElement, private onClose: () => void) {
    el.setAttribute('role', 'dialog');
    el.removeAttribute('aria-live');
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-close]')) { this.close(); return; }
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
    const area = a.breakArea;
    const withChip = gatherChip(a);
    const key = [a.eff.state, a.eff.stale, a.eff.line, a.eff.updatedAt, Math.floor(Date.now() / 30000), area, withChip, uiFlags.feed].join('|');
    if (key === this.shownKey) return;
    const lineChanged = this.shownKey.split('|')[2] !== a.eff.line || this.shownKey === '';
    this.shownKey = key;
    this.el.setAttribute('aria-label', `${m.name}, ${stateLabel(a)}`);
    const known = uiFlags.feed === 'ok' || uiFlags.demo;
    const f = freshOf(a);
    const waiting = known && a.eff.state === 'waiting';
    const dot = dotOf(a);
    const q = <T extends HTMLElement>(sel: string) => this.el.querySelector<T>(sel)!;
    q('[data-status]').innerHTML = `<span class="chip status"><span class="dot${dot === 'none' ? ' s-none' : ''}"${dot === 'none' ? '' : ` style="background:${STATE_COLOR[dot]}"`}></span>${esc(stateLabel(a))}</span>${area ? `<span class="chip">On break, ${esc(area)}</span>` : ''}${withChip ? `<span class="chip">${esc(withChip)}</span>` : ''}`;
    q('[data-updated]').textContent = !known ? (uiFlags.feed === 'down' ? "Can't reach the office feed yet" : 'Loading the feed') : a.eff.updatedAt ? `Last update ${relTime(a.eff.updatedAt)}, ${formatET(a.eff.updatedAt)}` : 'This bot has never sent a status';
    const blockedOn = known && a.eff.state === 'blocked' ? blockedOnName(a) ?? 'a teammate' : null;
    q('[data-ask]').innerHTML = waiting
      ? `<p class="ask${f.level === 2 ? ' red' : ''}"><span class="qmark" aria-hidden="true">?</span>Waiting on you for ${esc(ageLabel(f.ageMs))}. Open the chat to approve or reply.</p>`
      : blockedOn ? `<p class="ask blocked"><span class="qmark" aria-hidden="true">⊘</span>Blocked on ${esc(blockedOn)}, not on you.</p>` : '';
    this.el.querySelector('a.btn')?.classList.toggle('warm', waiting);
    const sp = q('[data-speech]');
    sp.classList.toggle('empty', !a.eff.line);
    // The note is the bot's real line. Without one, idle bots just say where they are.
    // Phase 1: a bot that never pushed, or a feed that never loaded, says exactly that.
    const text = !known ? (uiFlags.feed === 'down' ? 'Not loaded yet.' : 'Loading.')
      : f.kind === 'none' ? 'No update yet.'
      : a.eff.line || (a.eff.state === 'idle' ? (area ? `On break in the ${area}.` : 'Heading out for a break.') : 'No note.');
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
    return `<li><button type="button" class="person" data-item data-jump="${esc(o.botId)}"><span class="sw" style="background:${COLORS[o.color]}"></span><span class="pn">${esc(o.name)}</span><span class="pt">${esc(o.title)}</span></button></li>`;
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
    const chat = uiFlags.demo
      ? `<span class="btn ghost" aria-disabled="true">Open chat (off in the demo)</span>`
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
      <div class="sub">Founder, Serrano Studio · Final say on every bot</div>
      <p class="headline">${esc(ABOUT_ME.headline)}</p>
      <div class="meta"><span class="chip status"><span class="dot" style="background:var(--s-lead)"></span>In charge</span></div>`;
    const panels = {
      about: `<ul class="lines">${ABOUT_ME.lines.map((l) => `<li data-item tabindex="-1">${esc(l)}</li>`).join('')}</ul>`,
      projects: `<ul class="projects">${chips}</ul>`,
      team: this.teamPanel(m),
    };
    this.el.innerHTML = this.shell(left, ME_TABS, panels, 'About Marco');
    this.el.setAttribute('aria-labelledby', 'card-name');
    this.el.setAttribute('aria-label', `About ${ABOUT_ME.name}`);
    this.select(this.tab, false);
  }
}

export function summaryText(agents: BotAgent[], now = Date.now()) {
  const total = `${TEAM.length - 1} bots`;
  if (uiFlags.feed === 'down') return `${total} · Can't reach the office feed. Retrying.`;
  if (uiFlags.feed === 'loading' && !uiFlags.demo) return `${total} · Connecting to the office feed…`;
  // Phase 1: counted by what the status means now. "Just finished" is today (ET) only,
  // and bots that never pushed or went quiet for a week are counted apart, never as idle.
  const c = { working: 0, waiting: 0, blocked: 0, error: 0, done: 0, idle: 0, quiet: 0, none: 0 };
  for (const a of agents) {
    if (a.isLead) continue;
    const k = freshOf(a, now).kind;
    if (k === 'working' || k === 'stale') c.working++;
    else if (k === 'history') c.idle++;
    else c[k]++;
  }
  const parts: string[] = [];
  if (c.error) parts.push(`${c.error} stuck`);
  if (c.waiting) parts.push(`${c.waiting} waiting on you`);
  if (c.blocked) parts.push(`${c.blocked} blocked`);
  if (c.working) parts.push(`${c.working} working`);
  if (c.done) parts.push(`${c.done} just finished`);
  if (c.idle) parts.push(`${c.idle} idle`);
  if (c.quiet) parts.push(`${c.quiet} no recent update`);
  if (c.none) parts.push(`${c.none} no update yet`);
  return `${total} · ` + parts.join(' · ');
}

/** 1.5.0: a chip for a meeting or handoff the bot really pushed (via the `with` field). */
function gatherChip(a: BotAgent): string {
  const g = a.gatherPlan;
  const w = a.eff.with;
  if (!g || !w) return '';
  const name = (id: string) => TEAM.find((m) => m.botId === id)?.shortName ?? 'a teammate';
  if (g.kind === 'meeting') return `In a meeting with ${w.ids.map(name).join(', ')}`;
  return `Handing off to ${name(g.host)}`;
}
