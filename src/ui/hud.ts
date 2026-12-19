// Everything on top of the 3D view that is not a name tag or the bot card: the feed pill,
// activity feed, filters, search, shortcuts, settings, about panel, bot list and footer.
// Plain DOM, no framework. Nothing here runs per frame.
import { TEAM, isActiveBot, type BotState, type TeamMember } from '../team';
import { parseDeployedAt } from '../deployed';
import type { BotAgent } from '../scene/agents';
import type { Snapshot, HistoryEvent } from '../api';
import type { LightMode } from '../scene/lighting';
import { formatET } from '../scene/textures';
import { BUILT_WITH, CHANGELOG_URL } from '../copy';
import { esc, relTime, stateLabel, freshOf, dotOf, uiFlags } from '../ui';
import { urgencyCompare, ageLabel, agoLabel, validTs } from '../freshness';
import { feedKnown, filterCounts, needsOf, officeNow, pillView, type Filter, type FetchStatus } from '../status-view';

export type { Filter } from '../status-view';

const VERB: Record<BotState, string> = {
  working: 'started working', waiting: 'is waiting on you', blocked: 'got blocked', error: 'hit a problem', done: 'finished', idle: 'went idle',
};

export interface HudHooks {
  fly(botId: string): void;
  filter(active: Set<Filter>): void;
  light(mode: LightMode): void;
  sound(on: boolean): void;
  motion(reduce: boolean): void;
  /** Redraw the 3D view: the scene renders on demand, so the area a panel uncovers must be repainted. */
  redraw?(): void;
  /** 3.4: single-panel rule: opening a HUD panel (like search) closes an open bot card. */
  onOpenPanel?(): void;
}

type PanelName = 'search' | 'menu' | 'roster' | 'settings' | 'help' | 'about';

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
    // 2.3 (spec 2.6): menu items open their panel as if from the menu button, so focus goes back there
    document.querySelectorAll<HTMLButtonElement>('.site-head [data-panel], .toolbar [data-panel], #panel-menu [data-panel]').forEach((b) =>
      b.addEventListener('click', () => this.toggle(b.dataset.panel as PanelName, b.closest('#panel-menu') ? $('menu-btn') : b)));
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

    $('panel-filters').addEventListener('scroll', () => this.fade(), { passive: true });
    // desktop only: hide or show the status chips (the button is hidden on phones by CSS)
    $('filters-toggle').addEventListener('click', () => this.setFiltersOpen($('filters-toggle').getAttribute('aria-expanded') !== 'true', true));
    addEventListener('resize', () => { this.fade(); if (this.open === 'roster') this.placeRoster(); });
    $('roster-close').addEventListener('click', () => this.close(true));
    requestAnimationFrame(() => this.fade());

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

  /** Desktop status chips: shown unless the saved choice hid them. Phones always show the chips. */
  initFilters(open: boolean) { this.setFiltersOpen(open, false); }
  onFiltersToggle: (open: boolean) => void = () => undefined;

  private setFiltersOpen(open: boolean, user: boolean) {
    const btn = $('filters-toggle');
    btn.setAttribute('aria-expanded', String(open));
    const label = open ? 'Hide status filters' : 'Show status filters';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    document.documentElement.dataset.filtersOpen = open ? '1' : '0';
    // hiding the chips while a status filter is on would leave bots filtered with no visible way to undo it
    if (!open && this.active.size) { this.active.clear(); this.syncFilters(); this.hooks.filter(this.active); }
    if (user) this.onFiltersToggle(open);
    this.hooks.redraw?.();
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
    this.hooks.onOpenPanel?.();
    if (this.open) this.close(false, true);
    this.open = p;
    this.opener = btn ?? document.querySelector<HTMLElement>(`.site-head [data-panel=${p}], .toolbar [data-panel=${p}]`);
    this.opener?.setAttribute('aria-expanded', 'true');
    this.opener?.classList.add('on');
    if (p === 'roster') {
      $('roster').inert = false;
      $('roster').classList.remove('sr-only');
      $('roster').classList.add('panel', 'open');
      this.placeRoster();
      $('roster-list').querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      this.hooks.redraw?.();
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

  /** 2.3: the closed roster is inert (no hidden tab stops), and closing it always hands focus back to
   *  its toggle, unless another panel is opening and takes focus itself. */
  close(restoreFocus: boolean, switching = false) {
    const p = this.open;
    if (!p) return;
    this.open = null;
    this.opener?.setAttribute('aria-expanded', 'false');
    this.opener?.classList.remove('on');
    if (p === 'roster') {
      $('roster').classList.add('sr-only');
      $('roster').classList.remove('panel', 'open');
      $('roster').inert = true;
      if (!switching) restoreFocus = true;
    } else {
      $(`panel-${p}`).hidden = true;
    }
    if (restoreFocus) this.opener?.focus();
    this.opener = null;
    this.hooks.redraw?.();
  }

  /** Right under the feed pill and Bot list button. When the state chips would sit under the list
   *  (narrow windows, phones), it drops below them instead. The list always ends above the screen edge. */
  private placeRoster() {
    const el = $('roster');
    const row = document.querySelector('.toolbar-row')!.getBoundingClientRect();
    const chips = $('panel-filters').getBoundingClientRect();
    const overlapsChips = this.phone.matches || chips.right + 8 > el.getBoundingClientRect().left;
    const anchor = overlapsChips ? document.querySelector('.hud-top')!.getBoundingClientRect().bottom : row.bottom;
    const top = Math.round(anchor) + 8;
    el.style.top = `${top}px`;
    el.style.maxHeight = `${Math.max(160, innerHeight - top - 14)}px`;
  }

  private onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    const typing = t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox' && (t as HTMLInputElement).type !== 'radio' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (this.open !== 'search') this.show('search'); return; }
    if (e.key === 'Escape') {
      if (this.open) { e.preventDefault(); this.close(true); }
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); this.show('search'); }
    else if (e.key === '?') { e.preventDefault(); this.open === 'help' ? this.close(true) : this.show('help'); }
    else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      // F brings hidden desktop chips back before jumping to them
      if (!this.phone.matches && $('filters-toggle').getAttribute('aria-expanded') !== 'true') this.setFiltersOpen(true, true);
      document.querySelector<HTMLElement>('#panel-filters .fchip[data-filter]:not([data-filter=""])')?.focus();
    }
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
    const clear = document.querySelector('#panel-filters .clear') as HTMLElement;
    clear.hidden = this.active.size === 0;
    // 2.3: with a filter on, Clear is the first chip and the pressed chip is brought into view (instant under reduced motion)
    const tray = $('panel-filters');
    if (this.active.size) {
      const first = tray.querySelector<HTMLElement>('.fchip.on');
      tray.scrollLeft = 0;
      first?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'instant' as ScrollBehavior });
    }
    // polite live message: "Showing No update, 4 bots" (buckets are disjoint, so the counts add up)
    const chips = [...this.active].map((f) => tray.querySelector<HTMLElement>(`[data-filter="${f}"]`)).filter((e): e is HTMLElement => !!e);
    const names = chips.map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim());
    const total = chips.reduce((a, e) => a + (Number(e.querySelector('.n')?.textContent) || 0), 0);
    $('filter-live').textContent = this.active.size ? `Showing ${names.join(', ')}, ${total} ${total === 1 ? 'bot' : 'bots'}` : '';
    this.fade();
  }

  /** 24px fade on whichever side of the chip row still has hidden chips; none at the ends. */
  fade() {
    const t = $('panel-filters');
    const more = t.scrollWidth > t.clientWidth + 1;
    const start = more && t.scrollLeft > 1, end = more && t.scrollLeft < t.scrollWidth - t.clientWidth - 1;
    if (start && end) t.dataset.fade = 'both'; else if (start) t.dataset.fade = 'start'; else if (end) t.dataset.fade = 'end'; else delete t.dataset.fade;
  }

  /**
   * Counts on the filter chips, by what each status means now (same buckets as the
   * filter itself). No numbers at all until a snapshot arrived: a failed load is not zero.
   */
  counts(now = officeNow()) {
    // Active bots only. A scenery pose during Simulate work must not add to these chips.
    const bots = this.agents.filter((a) => isActiveBot(a.member));
    const c = filterCounts(bots.map((a) => freshOf(a, now).kind), feedKnown(uiFlags.feed, uiFlags.demo));
    document.querySelectorAll<HTMLElement>('#panel-filters .fchip[data-filter]').forEach((b) => {
      const f = b.dataset.filter as Filter;
      if (f) b.querySelector('.n')!.textContent = c ? String(c[f]) : '';
    });
    this.fade();
  }

  // ---------- feed pill ----------
  /** Phase 1.1: the text comes from status-view's pillView, so node tests the exact words. */
  pill(snap: Snapshot | null, fetch: FetchStatus, now = officeNow()) {
    const el = $('feed-pill');
    const txt = $('feed-pill-text');
    const { cls, msg, short } = pillView(snap ? snap.feed : null, fetch, now);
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
    // 2.3 (spec 2.7): "Latest" shows the 4 newest changes, no detail line; the bot card has the rest
    history = history.slice(0, 4);
    $('feed-count').textContent = history.length ? 'ET' : '';
    if (!history.length) {
      ol.innerHTML = `<li class="empty">No status changes logged yet.${since ? ` Logging since ${esc(formatET(since))}.` : ''}</li>`;
      return;
    }
    ol.innerHTML = history.map((h) => {
      const a = this.byId.get(h.botId);
      const name = a ? a.member.shortName : 'A bot';
      return `<li><button type="button" data-bot="${esc(h.botId)}">
        <time${validTs(h.at) ? ` datetime="${new Date(h.at).toISOString()}"` : ''}>${esc(clock(h.at))}</time>
        <span class="dot s-${h.state}" aria-hidden="true"></span>
        <span class="what"><b>${esc(name)}</b> ${VERB[h.state]}</span>
      </button></li>`;
    }).join('');
  }

  // ---------- screen reader list / bot list ----------
  roster() {
    const now = officeNow();
    const key = uiFlags.feed + this.agents.map((a) => `${a.eff.state}${a.eff.stale ? 's' : ''}${a.eff.line}${relTime(a.eff.updatedAt, now)}${stateLabel(a, now)}`).join('|');
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    // Phase 1: errors on top, then waiting oldest first, then blocked, stale, working, done today, quiet last.
    const rank = (a: BotAgent) => a.member.scenery
      ? { f: { kind: 'none' as const, ageMs: null, level: 0 as const }, since: 0, botId: a.member.botId }
      : { f: freshOf(a, now), since: validTs(a.eff.since) ? a.eff.since : validTs(a.eff.updatedAt) ? a.eff.updatedAt : 0, botId: a.member.botId };
    const list = this.agents.slice().sort((p, q) => (p.isLead ? -1 : q.isLead ? 1 : urgencyCompare(rank(p), rank(q))));
    $('roster-list').innerHTML = list.map((a) => {
      const m = a.member;
      const archival = !!m.scenery;
      const st = a.isLead ? 'The human in charge' : stateLabel(a);
      const f = freshOf(a, now);
      const upd = a.isLead || archival ? '' : f.kind === 'stale' && validTs(a.eff.updatedAt) ? `, last seen ${agoLabel(f.ageMs)}` : `, ${relTime(a.eff.updatedAt, now)}`;
      const line = !archival && a.eff.line ? `. ${a.eff.line}` : '';
      return `<li><button type="button" data-bot="${esc(m.botId)}">
        <span class="dot s-${a.isLead ? 'lead' : dotOf(a, now)}" aria-hidden="true"></span>
        <span class="nm">${esc(m.name)}</span>
        <span class="st">${esc(st)}${esc(upd)}${esc(line)}</span>
      </button></li>`;
    }).join('');
  }

  // ---------- waiting on Marco banner (Phase 1) ----------
  /**
   * Who needs Marco, with ages. Errors first (they stay until a newer status replaces
   * them), then waiting oldest first. Hidden when nobody needs him or the feed never loaded.
   */
  needs(now = officeNow()) {
    const el = $('needs');
    // Same gate as the chips: scenery simulation states are not people waiting on Marco.
    const bots = this.agents.filter((a) => isActiveBot(a.member));
    const { errors, queue, label } = needsOf(bots.map((a) => ({ botId: a.member.botId, ...a.eff })), now, feedKnown(uiFlags.feed, uiFlags.demo));
    const key = [errors.map((e) => e.botId + e.since), queue.map((q) => q.botId + q.since), Math.floor(now / 60000)].join('|');
    if (key === this.needsKey) return;
    this.needsKey = key;
    if (!label) { el.hidden = true; el.innerHTML = ''; return; }
    const name = (id: string) => this.byId.get(id)?.member.shortName ?? 'A bot';
    const items: string[] = [];
    for (const e of errors) {
      items.push(`<li><button type="button" class="err" data-bot="${esc(e.botId)}"><b>${esc(name(e.botId))}</b> hit a problem, ${esc(agoLabel(e.ageMs))}</button></li>`);
    }
    for (const q of queue) {
      items.push(`<li><button type="button" class="lvl-${q.level}" data-bot="${esc(q.botId)}"><b>${esc(name(q.botId))}</b> ${esc(ageLabel(q.ageMs))}</button></li>`);
    }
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
      <p class="links">${demo ? '<a href="/demo-ops">Sample ops tour (fictional data)</a>' : ''}<a href="${CHANGELOG_URL}" target="_blank" rel="noopener noreferrer">Changelog</a>
      <a href="${BUILT_WITH.caseStudyUrl}" target="_blank" rel="noopener noreferrer">Case study</a></p>
      <p class="note small">The app is private for Marco. The code repo is public. Simulate work is a local browser preview only and never changes live bot status.</p>`;
  }

  private renderBuilt() {
    $('built').innerHTML = `How it's built: ${esc(BUILT_WITH.stack)}. ${esc(BUILT_WITH.budget)}. ${esc(BUILT_WITH.perf)}. <a href="${BUILT_WITH.caseStudyUrl}" target="_blank" rel="noopener noreferrer">Case study</a>`;
  }

  lightNote(text: string) { $('light-note').textContent = text; }
  setMotion(on: boolean) { $<HTMLInputElement>('opt-motion').checked = on; }
  setSound(on: boolean) { $<HTMLInputElement>('opt-sound').checked = on; }
}
