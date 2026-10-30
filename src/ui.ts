import * as THREE from 'three';
import { TEAM, COLORS, type TeamMember } from './team';
import type { BotAgent } from './scene/agents';
import { formatET } from './scene/textures';
import { ABOUT_ME } from './copy';

/** Set by main: the demo has no real chats to open. */
export const uiFlags = { demo: false };
export const reduceMotion = () => document.documentElement.dataset.reduceMotion === '1';

const STATE_LABEL: Record<string, string> = {
  working: 'Working', waiting: 'Waiting on Marco', error: 'Hit a problem', done: 'Done', idle: 'Idle',
};
const STATE_COLOR: Record<string, string> = {
  working: 'var(--s-working)', waiting: 'var(--s-waiting)', error: 'var(--s-error)', done: 'var(--s-done)', idle: 'var(--s-idle)',
};

export function stateLabel(a: BotAgent) {
  if (a.eff.state === 'working' && a.eff.stale) return 'Working (no update in 10+ min)';
  return STATE_LABEL[a.eff.state];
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

interface TagEl { el: HTMLDivElement; key: string; st: string; stale: boolean; line: string; x: number; y: number; w: number; h: number; vis: boolean; expanded: boolean; faded: boolean }

export class Tags {
  private tags = new Map<string, TagEl>();
  private v = new THREE.Vector3();
  hovered: string | null = null;

  constructor(private host: HTMLElement, private agents: BotAgent[]) {
    for (const a of agents) {
      const el = document.createElement('div');
      el.className = 'tag' + (a.isLead ? ' lead' : '');
      host.appendChild(el);
      this.tags.set(a.member.botId, { el, key: '', st: '', stale: false, line: '', x: -1, y: -1, w: 0, h: 0, vis: true, expanded: false, faded: false });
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
    if (t.key !== '' && t.st === e.state && t.stale === e.stale && t.line === e.line && t.expanded === expanded) return;
    t.key = '1';
    t.st = e.state; t.stale = e.stale; t.line = e.line;
    t.expanded = expanded;
    t.el.dataset.state = a.eff.state;
    t.el.dataset.stale = a.eff.stale ? '1' : '0';
    t.el.classList.toggle('expanded', expanded);
    const name = expanded ? m.name : m.shortName;
    let html = `<span class="row"><span class="dot"></span><span>${esc(name)}</span>${a.eff.state === 'waiting' && !expanded ? '<span class="waiting">waiting on Marco</span>' : ''}</span>`;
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

  update(camera: THREE.Camera, width: number, height: number, selected: string | null) {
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
      it.pri = expanded ? 4 : id === selected ? 3 : t.faded ? 0.5 : a.isLead ? 2.5 : a.eff.state === 'waiting' ? 2.2 : a.eff.state !== 'idle' ? 2 : 1;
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

/** Gap kept between tags, in px. */
const MX = 6, MY = 3;
/** Where a tag may move to dodge another one, in tag widths / heights. Small on purpose. */
const NUDGES: [number, number][] = [[0, 0], [0, -1], [-0.5, 0], [0.5, 0], [-0.5, -1], [0.5, -1]];

// ---------- card ----------

export class Card {
  botId: string | null = null;
  private typing: ReturnType<typeof setInterval> | null = null;
  private shownKey = '';
  /** Return true when something on top (a panel) should get Esc first. */
  escGuard: () => boolean = () => false;

  constructor(private el: HTMLElement, private onClose: () => void) {
    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-close]')) this.close();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.botId && !this.escGuard()) this.close(); });
  }

  open(a: BotAgent, focus = false) {
    this.botId = a.member.botId;
    this.shownKey = '';
    this.refresh(a);
    this.el.hidden = false;
    if (focus) this.el.querySelector<HTMLElement>('[data-close]')?.focus({ preventScroll: true });
  }

  close() {
    this.botId = null;
    this.el.hidden = true;
    if (this.typing) clearInterval(this.typing);
    this.typing = null;
    this.onClose();
  }

  refresh(a: BotAgent) {
    if (a.member.botId !== this.botId) return;
    if (a.isLead) { this.aboutMe(); return; }
    const m: TeamMember = a.member;
    const area = a.breakArea;
    const key = [a.eff.state, a.eff.stale, a.eff.line, a.eff.updatedAt, Math.floor(Date.now() / 30000), area].join('|');
    if (key === this.shownKey) return;
    const lineChanged = this.shownKey.split('|')[2] !== a.eff.line || this.shownKey === '';
    this.shownKey = key;
    this.el.classList.remove('me');
    this.el.setAttribute('aria-label', `${m.name}, ${stateLabel(a)}`);
    const color = COLORS[m.color];
    const waiting = a.eff.state === 'waiting';
    // A deep link into the Grok Bot app. There is no approve button here on purpose: the
    // bots never read approvals from this site, so a button would only pretend.
    const href = `grokbot://app/v1/agent?id=${encodeURIComponent(m.botId)}`;
    const chat = uiFlags.demo
      ? `<div class="actions"><span class="btn ghost" aria-disabled="true">Open chat (off in the demo)</span></div>`
      : `<div class="actions"><a class="btn${waiting ? ' warm' : ''}" href="${href}">Open chat</a></div>`;
    const ask = waiting ? `<p class="ask"><span class="qmark" aria-hidden="true">?</span>Waiting on you. Open the chat to approve or reply.</p>` : '';
    const updated = a.eff.updatedAt ? `Last updated ${relTime(a.eff.updatedAt)} · ${formatET(a.eff.updatedAt)}` : 'No update yet';
    this.el.innerHTML = `
      <div class="top">
        <div class="portrait" style="background:${color}"></div>
        <div><h2>${esc(m.name)}</h2><div class="title">${esc(m.title)}</div></div>
        <button class="close" type="button" data-close aria-label="Close">×</button>
      </div>
      <p class="about">${esc(m.about)}</p>
      <div class="meta">
        <span class="chip">${esc(m.department)}</span>
        <span class="chip"><span class="dot" style="background:${STATE_COLOR[a.eff.state]}"></span>${esc(stateLabel(a))}</span>
        ${area ? `<span class="chip">On break, ${esc(area)}</span>` : ''}
      </div>
      ${ask}
      <div class="speech${a.eff.line ? '' : ' empty'}" data-speech></div>
      <div class="updated">${esc(updated)}</div>
      ${chat}`;
    const sp = this.el.querySelector<HTMLElement>('[data-speech]')!;
    // The note is the bot's real line. Without one, idle bots just say where they are.
    const text = a.eff.line || (a.eff.state === 'idle' ? (area ? `On break in the ${area}.` : 'Heading out for a break.') : 'No note.');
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

  /** Marco's own card: a short About Me. All the words live in copy.ts. */
  private aboutMe() {
    if (this.shownKey === 'me') return;
    this.shownKey = 'me';
    this.el.classList.add('me');
    this.el.setAttribute('aria-label', `About ${ABOUT_ME.name}`);
    const chips = ABOUT_ME.projects.map((p) => p.url
      ? `<a class="chip pj" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)}<span aria-hidden="true">↗</span></a>`
      : `<span class="chip pj">${esc(p.name)}${p.note ? `<em>${esc(p.note)}</em>` : ''}</span>`).join('');
    this.el.innerHTML = `
      <div class="top">
        <div class="portrait" style="background:${COLORS.gold}"></div>
        <div><div class="eyebrow">About me</div><h2>${esc(ABOUT_ME.name)}</h2></div>
        <button class="close" type="button" data-close aria-label="Close">×</button>
      </div>
      <p class="headline">${esc(ABOUT_ME.headline)}</p>
      <ul class="lines">${ABOUT_ME.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <div class="eyebrow">Projects</div>
      <div class="meta projects">${chips}</div>`;
  }
}

export function summaryText(agents: BotAgent[]) {
  const c = { working: 0, waiting: 0, error: 0, done: 0, idle: 0 };
  for (const a of agents) if (!a.isLead) c[a.eff.state]++;
  const parts: string[] = [];
  if (c.working) parts.push(`${c.working} working`);
  if (c.waiting) parts.push(`${c.waiting} waiting on you`);
  if (c.error) parts.push(`${c.error} stuck`);
  if (c.done) parts.push(`${c.done} just finished`);
  if (c.idle) parts.push(`${c.idle} idle`);
  return `${TEAM.length - 1} bots · ` + parts.join(' · ');
}
