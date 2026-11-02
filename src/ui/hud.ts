// Everything on top of the 3D view that is not a name tag or the bot card: the feed pill,
// activity feed, filters, search, shortcuts, settings, about panel, bot list and footer.
// Plain DOM, no framework. Nothing here runs per frame.
import { TEAM, type BotState, type TeamMember } from '../team';
import { parseDeployedAt } from '../deployed';
import type { BotAgent } from '../scene/agents';
import type { Snapshot, HistoryEvent } from '../api';
import type { LightMode } from '../scene/lighting';
import { formatET } from '../scene/textures';
import { BUILT_WITH, CHANGELOG_URL } from '../copy';
import { esc, relTime, stateLabel, freshOf, dotOf, uiFlags } from '../ui';
import { urgencyCompare, waitingQueue, ageLabel, agoLabel } from '../freshness';

export type Filter = 'working' | 'waiting' | 'blocked' | 'error' | 'idle';
/** Done counts as idle for filtering: it is a short resting state between jobs. */
export const filterOf = (s: BotState): Filter => (s === 'done' ? 'idle' : s);

const VERB: Record<BotState, string> = {
  working: 'started working', waiting: 'is waiting on Marco', blocked: 'is blocked on a teammate', error: 'hit a problem', done: 'finished', idle: 'went idle',
};

export interface HudHooks {
  fly(botId: string): void;
  filter(active: Set<Filter>): void;
  light(mode: LightMode): void;
  sound(on: boolean): void;
  motion(reduce: boolean): void;
}

type PanelName = 'search' | 'filters' | 'roster' | 'settings' | 'help' | 'about';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clock = (ms: number) => formatET(ms, false).replace(/ ET$/, '');

export class Hud {
  private open: PanelName | null = null;
  private opener: HTMLElement | null = null;
  private active = new Set<Filter>();
  private results: TeamMember[] = [];
  private sel = 0;
  private rosterKey = '';
  private feedKey = '';
  private needsKey = '';
  private byId: Map<string, BotAgent>;
  private phone = matchMedia('(max-width: 640px)');

  constructor(private agents: BotAgent[], private hooks: HudHooks, opts: { light: LightMode; sound: boolean; reduceMotion: boolean; demo: boolean }) {
    this.byId = new Map(agents.map((a) => [a.member.botId, a]));

    // toolbar buttons
    document.querySelectorAll<HTMLButtonElement>('.toolbar [data-panel]').forEach((b) =>
      b.addEventListener('click', () => this.toggle(b.dataset.panel as PanelName, b)));
    $('feed-pill').addEventListener('click', () => this.setFeedOpen(true, true));

    // filters
    document.querySelectorAll<HTMLButtonElement>('#panel-filters .fchip').forEach((b) =>
      b.addEventListener('click', () => {
        const f = b.dataset.filter as Filter | '';
        if (!f) this.active.clear();
        else if (this.active.has(f)) this.active.delete(f);
        else this.active.add(f);
        this.syncFilters();
        this.hooks.filter(this.active);
      }));

    // search
    const input = $<HTMLInputElement>('search-input');
    input.addEventListener('input', () => { this.sel = 0; this.search(input.value); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!this.results.length) return;
        this.sel = (this.sel + (e.key === 'ArrowDown' ? 1 : -1) + this.results.length) % this.results.length;
        this.paintResults();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const m = this.results[this.sel];
        if (m) { this.close(false); this.hooks.fly(m.botId); }
      }
    });
    $('search-results').addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('[data-bot]');
      if (li) { this.close(false); this.hooks.fly(li.dataset.bot!); }
    });

    // settings
    document.querySelectorAll<HTMLInputElement>('input[name=light]').forEach((r) => {
      r.checked = r.value === opts.light;
      r.addEventListener('change', () => { if (r.checked) this.hooks.light(r.value as LightMode); });
    });
    const snd = $<HTMLInputElement>('opt-sound');
    snd.checked = opts.sound;
    snd.addEventListener('change', () => this.hooks.sound(snd.checked));
    const mot = $<HTMLInputElement>('opt-motion');
    mot.checked = opts.reduceMotion;
    mot.addEventListener('change', () => this.hooks.motion(mot.checked));

    // feed
    $('feed-toggle').addEventListener('click', () => this.setFeedOpen($('feed-toggle').getAttribute('aria-expanded') !== 'true', true));
    $('feed-list').addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('[data-bot]');
      if (li) this.hooks.fly(li.dataset.bot!);
    });
    $('needs').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-bot]');
      if (b) this.hooks.fly(b.dataset.bot!);
    });
    $('roster-list').addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('[data-bot]');
      if (li) this.hooks.fly(li.dataset.bot!);
    });

    // keyboard shortcuts
    addEventListener('keydown', (e) => this.onKey(e));
    // clicking the scene closes an open panel
    $('scene').addEventListener('pointerdown', () => { if (this.open && this.open !== 'roster') this.close(false); });

    this.renderAbout(opts.demo);
    this.renderBuilt();
  }

  /** Desktop opens the feed by default, phones keep it collapsed. */
  initFeed(saved: boolean | null) { this.setFeedOpen(saved ?? !this.phone.matches, false); }
  onFeedToggle: (open: boolean) => void = () => undefined;

  private setFeedOpen(open: boolean, user: boolean) {
    $('feed-toggle').setAttribute('aria-expanded', String(open));
    $('feed').classList.toggle('open', open);
    if (user) this.onFeedToggle(open);
  }

  // ---------- panels ----------
  private toggle(p: PanelName, btn: HTMLElement) {
    if (this.open === p) this.close(true);
    else this.show(p, btn);
  }

  show(p: PanelName, btn?: HTMLElement) {
    if (this.open) this.close(false);
    this.open = p;
    this.opener = btn ?? document.querySelector<HTMLElement>(`.toolbar [data-panel=${p}]`);
    this.opener?.setAttribute('aria-expanded', 'true');
    this.opener?.classList.add('on');
    if (p === 'roster') {
      $('roster').classList.remove('sr-only');
      $('roster').classList.add('panel', 'open');
      $('roster-list').querySelector<HTMLElement>('button')?.focus();
      return;
    }
    const el = $(`panel-${p}`);
    el.hidden = false;
    if (p === 'search') {
      const i = $<HTMLInputElement>('search-input');
      i.value = '';
      this.search('');
      i.focus();
    } else {
      el.querySelector<HTMLElement>('button, input, a')?.focus({ preventScroll: true });
    }
  }

  close(restoreFocus: boolean) {
    const p = this.open;
    if (!p) return;
    this.open = null;
    this.opener?.setAttribute('aria-expanded', 'false');
    this.opener?.classList.remove('on');
    if (p === 'roster') {
      $('roster').classList.add('sr-only');
      $('roster').classList.remove('panel', 'open');
    } else {
      $(`panel-${p}`).hidden = true;
    }
    if (restoreFocus) this.opener?.focus();
    this.opener = null;
  }

  private onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    const typing = t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox' && (t as HTMLInputElement).type !== 'radio' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (e.key === 'Escape') {
      if (this.open) { e.preventDefault(); this.close(true); }
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); this.show('search'); }
    else if (e.key === '?') { e.preventDefault(); this.open === 'help' ? this.close(true) : this.show('help'); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); this.open === 'filters' ? this.close(true) : this.show('filters'); }
  }

  /** True while any panel (not the card) wants Esc. */
  get anyOpen() { return this.open !== null; }

  // ---------- search ----------
  private search(q: string) {
    const s = q.trim().toLowerCase();
    const list = TEAM.filter((m) => !s || [m.name, m.shortName, m.title, m.formal ?? '', m.department].some((x) => x.toLowerCase().includes(s)));
    // names that start with the query first
    list.sort((a, b) => Number(!a.name.toLowerCase().startsWith(s)) - Number(!b.name.toLowerCase().startsWith(s)));
    this.results = list.slice(0, 8);
    this.paintResults();
  }

  private paintResults() {
    const ul = $('search-results');
    const input = $('search-input');
    if (!this.results.length) {
      ul.innerHTML = '<li class="empty" role="option" aria-disabled="true">No bot by that name.</li>';
      input.removeAttribute('aria-activedescendant');
      return;
    }
    ul.innerHTML = this.results.map((m, i) => {
      const a = this.byId.get(m.botId);
      const st = a && !a.isLead ? dotOf(a) : a?.isLead ? 'lead' : 'idle';
      return `<li id="sr-${i}" role="option" data-bot="${esc(m.botId)}" aria-selected="${i === this.sel}" class="${i === this.sel ? 'sel' : ''}">
        <span class="dot s-${st}" aria-hidden="true"></span><span class="nm">${esc(m.name)}</span><span class="tt">${esc(m.title)}</span></li>`;
    }).join('');
    input.setAttribute('aria-activedescendant', `sr-${this.sel}`);
    ul.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- filters ----------
  private syncFilters() {
    document.querySelectorAll<HTMLButtonElement>('#panel-filters .fchip[data-filter]').forEach((b) => {
      const f = b.dataset.filter as Filter | '';
      if (f) { const on = this.active.has(f); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); }
    });
    (document.querySelector('#panel-filters .clear') as HTMLElement).hidden = this.active.size === 0;
    document.querySelector('.toolbar [data-panel=filters]')!.classList.toggle('dotted', this.active.size > 0);
  }

  /** Counts on the filter chips, from the bots' current state. */
  counts() {
    const c: Record<Filter, number> = { working: 0, waiting: 0, blocked: 0, error: 0, idle: 0 };
    for (const a of this.agents) if (!a.isLead) c[filterOf(a.eff.state)]++;
    document.querySelectorAll<HTMLElement>('#panel-filters .fchip[data-filter]').forEach((b) => {
      const f = b.dataset.filter as Filter;
      if (f) b.querySelector('.n')!.textContent = String(c[f]);
    });
  }

  // ---------- feed pill ----------
  pill(snap: Snapshot | null, reachable: boolean, now = Date.now()) {
    const el = $('feed-pill');
    const txt = $('feed-pill-text');
    let cls = 'live', msg = '', short = '';
    if (!reachable) {
      cls = 'off';
      msg = "Can't reach the feed. Showing last known state.";
      short = 'Feed offline';
    } else if (snap) {
      // Phase 1: Live means a bot pushed a status. Usage readings and the cron heartbeat
      // prove the worker is up, not that any bot is talking, so they don't count here.
      const last = snap.feed.lastPush ?? null;
      if (snap.feed.healthy && last) {
        const m = Math.floor((now - last) / 60000);
        msg = m < 1 ? 'Live, last update just now' : `Live, last update ${m}m ago`;
        short = m < 1 ? 'Live, just now' : `Live, ${m}m ago`;
      } else {
        cls = 'quiet';
        const since = last ?? snap.feed.watchingSince;
        msg = since ? `Feed quiet since ${formatET(since, now - since > 20 * 3600000)}` : 'Feed quiet, nothing heard yet';
        short = since ? `Quiet since ${clock(since)}` : 'Feed quiet';
      }
    } else {
      msg = 'Checking the feed…';
      short = 'Checking…';
    }
    el.dataset.state = cls;
    el.dataset.short = short;
    if (txt.textContent !== msg) txt.textContent = msg;
  }

  // ---------- activity feed ----------
  feed(history: HistoryEvent[], since: number | null) {
    const key = JSON.stringify([history.map((h) => [h.botId, h.state, h.at]), since]);
    if (key === this.feedKey) return;
    this.feedKey = key;
    const ol = $('feed-list');
    $('feed-count').textContent = history.length ? `last ${history.length}, ET` : '';
    if (!history.length) {
      ol.innerHTML = `<li class="empty">No status changes logged yet.${since ? ` Logging since ${esc(formatET(since))}.` : ''}</li>`;
      return;
    }
    ol.innerHTML = history.map((h) => {
      const a = this.byId.get(h.botId);
      const name = a ? a.member.shortName : 'A bot';
      return `<li><button type="button" data-bot="${esc(h.botId)}">
        <time datetime="${new Date(h.at).toISOString()}">${esc(clock(h.at))}</time>
        <span class="dot s-${h.state}" aria-hidden="true"></span>
        <span class="what"><b>${esc(name)}</b> ${VERB[h.state]}${h.line ? `<span class="ln">${esc(h.line)}</span>` : ''}</span>
      </button></li>`;
    }).join('');
  }

  // ---------- screen reader list / bot list ----------
  roster() {
    const now = Date.now();
    const key = uiFlags.feed + this.agents.map((a) => `${a.eff.state}${a.eff.stale ? 's' : ''}${a.eff.line}${relTime(a.eff.updatedAt, now)}${stateLabel(a, now)}`).join('|');
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    // Phase 1: errors on top, then waiting oldest first, then blocked, stale, working, done today, quiet last.
    const rank = (a: BotAgent) => ({ f: freshOf(a, now), since: a.eff.since ?? a.eff.updatedAt ?? 0 });
    const list = this.agents.slice().sort((p, q) => (p.isLead ? -1 : q.isLead ? 1 : urgencyCompare(rank(p), rank(q))));
    $('roster-list').innerHTML = list.map((a) => {
      const m = a.member;
      const st = a.isLead ? 'The human in charge' : stateLabel(a);
      const upd = a.isLead ? '' : `, ${relTime(a.eff.updatedAt, now)}`;
      return `<li><button type="button" data-bot="${esc(m.botId)}">
        <span class="dot s-${a.isLead ? 'lead' : dotOf(a, now)}" aria-hidden="true"></span>
        <span class="nm">${esc(m.name)}</span>
        <span class="st">${esc(st)}${esc(upd)}${a.eff.line ? `. ${esc(a.eff.line)}` : ''}</span>
      </button></li>`;
    }).join('');
  }

  // ---------- waiting on Marco banner (Phase 1) ----------
  /**
   * Who needs Marco, with ages. Errors first (they stay until a newer status replaces
   * them), then waiting oldest first. Hidden when nobody needs him or the feed never loaded.
   */
  needs(now = Date.now()) {
    const el = $('needs');
    const known = uiFlags.feed === 'ok' || uiFlags.demo;
    const bots = known ? this.agents.filter((a) => !a.isLead) : [];
    const errors = bots.filter((a) => a.eff.state === 'error' && a.eff.updatedAt != null)
      .sort((p, q) => (q.eff.since ?? q.eff.updatedAt!) - (p.eff.since ?? p.eff.updatedAt!));
    const queue = waitingQueue(bots.map((a) => ({ botId: a.member.botId, ...a.eff })), now);
    const key = [errors.map((a) => a.member.botId + (a.eff.since ?? a.eff.updatedAt)), queue.map((q) => q.botId + q.since), Math.floor(now / 60000)].join('|');
    if (key === this.needsKey) return;
    this.needsKey = key;
    if (!errors.length && !queue.length) { el.hidden = true; el.innerHTML = ''; return; }
    const name = (id: string) => this.byId.get(id)?.member.shortName ?? 'A bot';
    const items: string[] = [];
    for (const a of errors) {
      const age = now - (a.eff.since ?? a.eff.updatedAt!);
      items.push(`<li><button type="button" class="err" data-bot="${esc(a.member.botId)}"><b>${esc(a.member.shortName)}</b> hit a problem, ${esc(agoLabel(age))}</button></li>`);
    }
    for (const q of queue) {
      items.push(`<li><button type="button" class="lvl-${q.level}" data-bot="${esc(q.botId)}"><b>${esc(name(q.botId))}</b> ${esc(ageLabel(q.ageMs))}</button></li>`);
    }
    const label = queue.length && errors.length ? 'Needs you:' : queue.length ? `Waiting on you (${queue.length}), oldest first:` : 'Stuck:';
    el.hidden = false;
    el.innerHTML = `<span class="nlabel">${esc(label)}</span><ul>${items.join('')}</ul>`;
  }

  // ---------- about + footer ----------
  private renderAbout(demo: boolean) {
    const stamp = parseDeployedAt(__DEPLOYED_AT__);
    const deployed = stamp === null ? 'Not deployed yet' : formatET(stamp);
    $('panel-about').innerHTML = `
      <h2>About</h2>
      <dl class="kv">
        <dt>Version</dt><dd>${esc(__APP_VERSION__)}${demo ? ' (demo)' : ''}</dd>
        <dt>Last deploy</dt><dd>${esc(deployed)}</dd>
      </dl>
      <p class="note">${esc(BUILT_WITH.stack)}. ${esc(BUILT_WITH.budget)}.</p>
      <p class="note">${esc(BUILT_WITH.perf)}.</p>
      <p class="links"><a href="${CHANGELOG_URL}" target="_blank" rel="noopener noreferrer">Changelog</a>
      <a href="${BUILT_WITH.caseStudyUrl}" target="_blank" rel="noopener noreferrer">Case study</a></p>
      <p class="note small">The GitHub repo is private, so those links need access.</p>`;
  }

  private renderBuilt() {
    $('built').innerHTML = `How it's built: ${esc(BUILT_WITH.stack)}. ${esc(BUILT_WITH.budget)}. ${esc(BUILT_WITH.perf)}. <a href="${BUILT_WITH.caseStudyUrl}" target="_blank" rel="noopener noreferrer">Case study</a>`;
  }

  lightNote(text: string) { $('light-note').textContent = text; }
  setMotion(on: boolean) { $<HTMLInputElement>('opt-motion').checked = on; }
  setSound(on: boolean) { $<HTMLInputElement>('opt-sound').checked = on; }
}
