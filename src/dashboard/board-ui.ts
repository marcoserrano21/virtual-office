// 2.2: the board's behaviour. Drag with native Pointer Events (mouse: a 6 px move lifts; touch: a
// 300 ms long-press lifts), the keyboard (Space lifts, arrows move, Space drops, Esc cancels), and
// the card menu (Move to, Edit, Delete), which is also the screen reader and no-drag path. No DnD
// library. A card moves once the office has saved it (a failed save leaves it where it was, with Retry), and offers Undo; delete is permanent
// behind a confirm that names the item.
import { BOARDS, columnOf, fileFields, nameOf, rowOf, statusOf, type CardOp, type Fields } from '../board';
import type { DashboardResponse, DashboardSnapshot } from '../dashboard-model';
import { esc } from './view';
import { COPY } from './copy';
import { attachModalStepper } from '../ui/modal-stepper';
import { runSubmitMorph } from '../ui/submit-morph';
import { etToday, normalizeName } from '../manual-prospect';

export interface Saved { ok: boolean; status: number; body: Record<string, unknown> & { error?: string } }
export interface BoardCtx {
  data(): DashboardResponse | null;
  shown(): DashboardSnapshot | null;
  post(url: string, body: unknown): Promise<Saved | null>;
  refresh(): void;
  reload(): Promise<void>;
  toast(msg: string, action?: { label: string; run: () => void } | null, focus?: boolean): void;
  announce(msg: string): void;
  closeDrawer(): void;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** One wording for every failed save: "Not saved: <why>.", "Not saved. Try again.", or no answer at all. */
export const failText = (r: Saved, verb: string) => (!r.status ? `${verb}. The office did not answer.` : r.body.error ? `${verb}: ${r.body.error}.` : `${verb}. Try again.`);
// randomUUID: every browser we target has it on https and on 127.0.0.1
export const newClientId = () => crypto.randomUUID().replace(/-/g, '');

export function initBoard(ctx: BoardCtx) {
  const say = ctx.announce;
  const find = (key: string) => { const s = ctx.shown(); return s ? rowOf(s, key) : null; };
  const focusCard = (key: string) => requestAnimationFrame(() => (document.querySelector<HTMLElement>(`#panel [data-card-menu="${CSS.escape(key)}"]`) ?? $('panel')).focus());

  // ---------- saving: the card stays put, dimmed and "Saving…", until the office answers; client ids, Undo ----------
  const pending = new Map<string, string>();
  async function save(input: { key: string; op: CardOp['op']; status?: string; fields?: Fields; pick?: string }, done: string, fail: string): Promise<boolean> {
    const sig = JSON.stringify(input);
    const clientId = pending.get(sig) ?? newClientId();
    pending.set(sig, clientId);
    const el = document.querySelector(`#panel [data-card="${CSS.escape(input.key)}"]`);
    el?.setAttribute('aria-busy', 'true');
    const r = await ctx.post('/api/dashboard/card', { ...input, clientId });
    el?.removeAttribute('aria-busy');
    if (!r) return false;
    if (r.status) pending.delete(sig);
    if (!r.ok) {
      const again = r.status === 0 || r.status === 429 || r.status >= 500;
      ctx.toast(again ? `${fail}. Try again.` : failText(r, fail), again ? { label: 'Retry', run: () => void save(input, done, fail) } : null, again);
      ctx.announce(fail);
      return false;
    }
    const op = r.body.op as CardOp, d = ctx.data();
    if (d) { const cur = d.cards ?? []; d.cards = cur.some((x) => x.id === op.id) ? cur.map((x) => (x.id === op.id ? op : x)) : [...cur, op]; }
    ctx.refresh();
    ctx.toast(done, { label: 'Undo', run: () => void undo(op.id, input.key) });
    ctx.announce(done);
    return true;
  }
  async function undo(id: number, key: string) {
    const r = await ctx.post(`/api/dashboard/card/${id}/undo`, {});
    if (!r) return;
    if (!r.ok) { ctx.toast(failText(r, 'Not undone')); return; }
    const op = r.body.op as CardOp, d = ctx.data();
    if (d) d.cards = (d.cards ?? []).map((x) => (x.id === op.id ? op : x));
    ctx.refresh();
    ctx.toast('Undone.');
    ctx.announce('Undone.');
    focusCard(key);
  }
  function moveTo(key: string, status: string) {
    const f = find(key);
    if (!f) return;
    const name = nameOf(f.row), cols = BOARDS[f.kind], col = columnOf(f.kind, status)!;
    if (statusOf(f.row) === status) { say(`${name} is already in ${col.label}.`); return; }
    const i = cols.indexOf(col);
    void save({ key, op: 'move', status }, `${name} moved to ${col.label}${col.drop.length > 1 ? ` (${status})` : ''}, column ${i + 1} of ${cols.length}.`, `Couldn't move ${name}`).then((ok) => ok && focusCard(key)); // a failure keeps focus on Retry
  }

  // ---------- the card menu: Move to, Edit, Delete ----------
  const menu = $<HTMLDialogElement>('cmenu');
  let menuKey = '', menuBack = false;
  function openMenu(key: string, only: readonly string[] | null = null) {
    const f = find(key);
    const comm = key.startsWith('comm:') ? ctx.shown()?.communications.find((c) => `comm:${c.id}` === key) : null;
    if (!f && !comm) return;
    menuKey = key;
    menuBack = true;
    const name = comm ? `${comm.who ?? 'Unknown'}: ${comm.title}` : nameOf(f!.row);
    $('cmenu-title').textContent = name;
    $('cmenu-kind').textContent = only ? 'Move to' : 'Actions';
    const act = (id: string, label: string, cls = '') => `<li><button type="button" class="btn action-opt ${cls}" data-cm="${id}">${label}</button></li>`;
    // Marco Dec 24: Actions is a calm 2x2 grid, Edit / Move to / Generate Proposal / Delete.
    // Log lives in the drawer and on rows, so it no longer duplicates here.
    // When opened from inside the prospect drawer (which already shows Generate Proposal), omit duplicate.
    const drawerOpen = !!document.getElementById('drawer')?.hasAttribute('open');
    $('cmenu-actions').innerHTML = only ? '' : [
      ...(f ? [act('edit', 'Edit'), act('move', 'Move to\u2026')] : []),
      ...(f?.kind === 'prospect' && !drawerOpen ? [act('proposal', 'Generate Proposal')] : []),
      act('delete', '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-del"/></svg>Delete', 'del-btn'),
    ].join('');
    ($('cmenu-actions') as HTMLElement).hidden = !!only;
    const moveBox = $('cmenu-move') as HTMLElement;
    if (f) {
      const here = columnOf(f.kind, statusOf(f.row));
      const opts = BOARDS[f.kind].flatMap((c) => c.drop.map((st) => ({ c, s: st }))).filter((o) => !only || only.includes(o.s));
      $('cmenu-list').innerHTML = opts.map(({ c, s: st }) => {
        const cur = statusOf(f.row) === st || (c === here && c.drop.length === 1);
        return `<li><button type="button" class="btn move-opt" data-move-to="${esc(st)}"${cur ? ' aria-current="true"' : ''}>${esc(c.drop.length > 1 ? `${c.label}: ${st}` : c.label)}${cur ? ' <span class="note">(here)</span>' : ''}</button></li>`;
      }).join('');
    }
    moveBox.hidden = !only;
    menu.showModal();
    (menu.querySelector<HTMLElement>('.action-opt, .move-opt:not([aria-current]), .move-opt'))?.focus();
  }
  document.addEventListener('open-action-menu', (e) => openMenu((e as CustomEvent<string>).detail));
  menu.addEventListener('keydown', (e) => {
    const btns = [...menu.querySelectorAll<HTMLElement>('#cmenu-actions .btn, #cmenu-move:not([hidden]) .move-opt')];
    const i = btns.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); btns[(i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length].focus(); }
  });
  menu.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const mv = t.closest<HTMLElement>('[data-move-to]');
    const cm = t.closest<HTMLElement>('[data-cm]')?.dataset.cm;
    if (!mv && !cm) return;
    const key = menuKey;
    menuBack = false;
    menu.close();
    if (mv) moveTo(key, mv.dataset.moveTo!);
    else if (cm === 'move') { menuBack = false; openMenu(key, BOARDS[find(key)!.kind].flatMap((c) => c.drop)); }
    else if (cm === 'log') document.dispatchEvent(new CustomEvent('item-log', { detail: key }));
    else if (cm === 'proposal') document.dispatchEvent(new CustomEvent('generate-proposal', { detail: key }));
    else if (cm === 'edit') openEdit(key);
    else openDelete(key);
  });
  menu.addEventListener('close', () => { if (menuBack) (drawerBtn() ?? focusCard(menuKey)); });
  const drawerBtn = () => { const b = document.querySelector<HTMLElement>('#drawer[open] #drawer-menu'); b?.focus(); return b; };

  // ---------- edit ----------
  const edit = $<HTMLDialogElement>('cedit');
  let editKey = '';
  function openEdit(key: string) {
    const f = find(key);
    if (!f) return;
    ctx.closeDrawer();
    editKey = key;
    $('cedit-title').textContent = `Edit ${nameOf(f.row)}`;
    const v = fileFields(f.kind, f.row);
    for (const k of ['prospect', 'project']) { const fs = $<HTMLFieldSetElement>(`cedit-${k}`); fs.hidden = fs.disabled = k !== f.kind; }
    for (const el of edit.querySelectorAll<HTMLInputElement>(`#cedit-${f.kind} [name]`)) {
      if (el.type === 'checkbox') el.checked = Boolean(v[el.name]);
      else el.value = String(v[el.name] ?? '');
    }
    $('cedit-err').textContent = '';
    edit.showModal();
    edit.querySelector<HTMLElement>('fieldset:enabled [name]')?.focus();
  }
  edit.addEventListener('close', () => focusCard(editKey));
  $<HTMLFormElement>('cedit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = find(editKey);
    if (!f) { edit.close(); return; }
    const was = fileFields(f.kind, f.row), fields: Fields = {};
    for (const el of edit.querySelectorAll<HTMLInputElement>('fieldset:enabled [name]')) {
      if (el.type === 'checkbox') {
        if (el.checked !== Boolean(was[el.name])) fields[el.name] = el.checked;
        continue;
      }
      const nv = el.value.trim(), ov = was[el.name] === null ? '' : String(was[el.name]);
      if (nv !== ov) fields[el.name] = nv;
    }
    if (!Object.keys(fields).length) { edit.close(); return; }
    $('cedit-err').textContent = 'Saving…';
    const name = nameOf(f.row);
    const ok = await save({ key: editKey, op: 'edit', fields }, `${String(fields.name ?? name)} updated.`, `Couldn't save ${name}`);
    if (ok) edit.close(); else $('cedit-err').textContent = 'Not saved. Check the name for a duplicate, then try again.';
  });

  // ---------- permanent delete ----------
  const del = $<HTMLDialogElement>('cdel');
  let delKey = '', delName = '', delId = '';
  function openDelete(key: string) {
    const f = find(key);
    // 3.0.2: messages delete through the same confirm; the name shown is the drawer title.
    const comm = key.startsWith('comm:') ? ctx.shown()?.communications.find((c) => `comm:${c.id}` === key) : null;
    if (!f && !comm) return;
    ctx.closeDrawer();
    delKey = key; delName = comm ? `${comm.who ?? 'Unknown'}: ${comm.title}` : nameOf(f!.row); delId = newClientId();
    $('cdel-title').textContent = `Delete ${delName}?`;
    const bodyEl = $('cdel-body');
    if (key.startsWith('prospect:')) {
      const d = ctx.data();
      const props = (d?.proposals ?? []).filter((p) => p.prospectKey === key);
      const propIds = new Set(props.map((p) => p.id).filter((x): x is number => x !== null));
      const agrs = (d?.agreements ?? []).filter((a) => a.prospectKey === key || propIds.has(a.proposalId));
      const jobs = (d?.jobs ?? []).filter((j) => j.job.prospectKey === key || (j.job.proposalId !== null && propIds.has(j.job.proposalId)));
      const delivs = jobs.reduce((n, j) => n + j.deliverables.length, 0);
      const handoffs = jobs.reduce((n, j) => n + j.handoffs.length, 0);
      const invs = jobs.reduce((n, j) => n + j.invoices.filter((i) => !i.deletedAt).length, 0);
      const parts: string[] = [];
      if (props.length) parts.push(`${props.length} ${props.length === 1 ? 'proposal' : 'proposals'}`);
      if (agrs.length) parts.push(`${agrs.length} ${agrs.length === 1 ? 'agreement' : 'agreements'}`);
      if (jobs.length) parts.push(`${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}`);
      if (delivs) parts.push(`${delivs} ${delivs === 1 ? 'deliverable' : 'deliverables'}`);
      if (handoffs) parts.push(`${handoffs} ${handoffs === 1 ? 'handoff' : 'handoffs'}`);
      bodyEl.textContent = `This permanently removes ${delName}`
        + (parts.length ? ` and its linked ${parts.join(', ')}` : '')
        + ', plus everything logged on it. Totals drop to match.'
        + (invs ? ` ${invs} linked ${invs === 1 ? 'invoice stays' : 'invoices stay'} in Invoicing (audit record retained).` : ' Any invoice records stay in Invoicing (audit record retained).')
        + " The bots' brief files don't change. You can't undo this.";
    } else {
      bodyEl.textContent = "This removes the item for good, with everything logged on it, not just Paid and Hours. Totals drop to match. The bots' brief files don't change. You can't undo this.";
    }
    $('cdel-err').textContent = '';
    del.showModal();
    $('cdel-cancel').focus();
  }
  del.addEventListener('close', () => { if (delKey && find(delKey)) focusCard(delKey); });
  $('cdel-go').addEventListener('click', async () => {
    const go = $<HTMLButtonElement>('cdel-go');
    if (go.disabled) return;
    go.disabled = true;
    $('cdel-err').textContent = 'Deleting…';
    const r = await ctx.post('/api/dashboard/card/delete', { key: delKey, name: delName, clientId: delId });
    go.disabled = false;
    if (!r) return;
    if (!r.ok) { const msg = failText(r, 'Not deleted'); $('cdel-err').textContent = msg; ctx.toast(msg); return; }
    const name = delName;
    delKey = '';
    del.close();
    await ctx.reload();
    ctx.toast(`${name} deleted.`);
    ctx.announce(`${name} deleted.`);
    $('panel').focus();
  });


  // ---------- 3.0.2: Marco adds a prospect himself ----------
  const padd = $<HTMLDialogElement>('padd');
  const paddForm = $<HTMLFormElement>('padd-form');
  let paddId = '', paddDupeOk = false;
  const paddEls = {
    name: paddForm.querySelector<HTMLElement>('input[name="name"]')?.closest<HTMLElement>('.field'),
    area: paddForm.querySelector<HTMLElement>('input[name="area"]')?.closest<HTMLElement>('.field'),
    stageRow: paddForm.querySelector<HTMLElement>('select[name="status"]')?.closest<HTMLElement>('.padd-grid'),
    website: paddForm.querySelector<HTMLElement>('input[name="website"]')?.closest<HTMLElement>('.field'),
    contact: paddForm.querySelector<HTMLElement>('input[name="contact"]')?.closest<HTMLElement>('.field'),
    nextRow: paddForm.querySelector<HTMLElement>('input[name="nextStep"]')?.closest<HTMLElement>('.padd-grid'),
    intl: paddForm.querySelector<HTMLElement>('.intl-fold'),
    found: paddForm.querySelector<HTMLElement>('input[name="found"]')?.closest<HTMLElement>('.field'),
    note: paddForm.querySelector<HTMLElement>('textarea[name="note"]')?.closest<HTMLElement>('.field'),
    test: paddForm.querySelector<HTMLElement>('input[name="test"]')?.closest<HTMLElement>('.switch'),
  };
  const paddStepper = attachModalStepper({
    dialog: padd,
    form: paddForm,
    errEl: $('padd-err'),
    steps: [
      { label: 'Basics', elements: [paddEls.name, paddEls.area, paddEls.stageRow] },
      { label: 'Contact & next step', elements: [paddEls.website, paddEls.contact, paddEls.nextRow] },
      { label: 'Notes & details', elements: [paddEls.found, paddEls.note, paddEls.test] },
      { label: 'International', elements: [paddEls.intl] },
    ],
    validateStep(step) {
      if (step === 0) {
        const nameEl = paddForm.elements.namedItem('name') as HTMLInputElement;
        if (!nameEl.value.trim()) return { ok: false, msg: 'Name is required.', focusEl: nameEl };
        nameEl.removeAttribute('aria-invalid');
      }
      return { ok: true };
    },
  });
  function openAddProspect(dueDay?: string) {
    paddForm.reset();
    paddStepper.reset();
    const statusSel = paddForm.elements.namedItem('status') as HTMLSelectElement;
    statusSel.innerHTML = BOARDS.prospect.map((c) => `<optgroup label="${esc(c.label)}">${c.statuses.map((s) => `<option>${esc(s)}</option>`).join('')}</optgroup>`).join('');
    paddId = newClientId(); paddDupeOk = false;
    const found = paddForm.elements.namedItem('found') as HTMLInputElement;
    found.value = etToday(Date.now()); found.max = etToday(Date.now() + 86400000);
    if (dueDay) (paddForm.elements.namedItem('nextStepDue') as HTMLInputElement).value = dueDay;
    $('padd-err').textContent = '';
    ($('padd-go') as HTMLButtonElement).textContent = COPY.addProspect;
    padd.showModal();
    (paddForm.elements.namedItem('name') as HTMLInputElement).focus();
  }
  paddForm.addEventListener('input', () => { paddDupeOk = false; ($('padd-go') as HTMLButtonElement).textContent = COPY.addProspect; });
  paddForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = $('padd-go') as HTMLButtonElement;
    if (go.disabled) return;
    const fd = new FormData(paddForm);
    const name = String(fd.get('name') ?? '').trim();
    const err = $('padd-err');
    const nameEl = paddForm.elements.namedItem('name') as HTMLInputElement;
    if (!name) { err.textContent = 'Name is required.'; nameEl.setAttribute('aria-invalid', 'true'); paddStepper.jumpToField(nameEl); return; }
    nameEl.removeAttribute('aria-invalid');
    // warn before the round trip when the name already exists; second submit confirms
    const dupe = (ctx.shown()?.prospects ?? []).find((x) => normalizeName(x.name) === normalizeName(name));
    if (dupe && !paddDupeOk) { paddDupeOk = true; err.textContent = COPY.duplicateProspect(dupe.name); go.textContent = 'Add anyway'; go.focus(); return; }
    let added: { id: string; name: string } | null = null;
    err.textContent = '';
    const ok = await runSubmitMorph(go, async () => {
      const r = await ctx.post('/api/dashboard/prospect', {
        name, area: String(fd.get('area') ?? '').trim() || null, status: String(fd.get('status') ?? 'New'),
        confidence: String(fd.get('confidence') ?? '') || null, note: String(fd.get('note') ?? '').trim() || null,
        found: String(fd.get('found') ?? '') || null, test: fd.get('test') === 'on', clientId: paddId, allowDuplicate: paddDupeOk,
        website: String(fd.get('website') ?? '').trim() || null, contact: String(fd.get('contact') ?? '').trim() || null,
        nextStep: String(fd.get('nextStep') ?? '').trim() || null, nextStepDue: String(fd.get('nextStepDue') ?? '') || null, country:String(fd.get('country')??'').trim()||null, timezone:String(fd.get('timezone')??'').trim()||undefined, currency:String(fd.get('currency')??'USD'), language:String(fd.get('language')??'').trim()||undefined, phoneCode:String(fd.get('phoneCode')??'').trim()||null, addressCountry:String(fd.get('addressCountry')??'').trim()||null, asyncNote:String(fd.get('asyncNote')??'').trim()||null,
      });
      if (!r) return false;
      if (!r.ok) {
        if (r.body.duplicateName) { paddDupeOk = true; err.textContent = COPY.duplicateProspect(String(r.body.duplicateName)); go.textContent = 'Add anyway'; }
        else err.textContent = failText(r, 'Not added');
        return false;
      }
      added = r.body.prospect as { id: string; name: string };
      return true;
    }, ctx.announce, 'Prospect added.');
    if (!ok || !added) return;
    const prospect = added as { id: string; name: string };
    padd.close();
    await ctx.reload();
    ctx.toast(`${prospect.name} added to prospects.`);
    ctx.announce(`${prospect.name} added to prospects.`);
    location.hash = `prospect:${prospect.id}`;
  });

  // ---------- clicks: menus, drawer actions, conflicts, board switches ----------
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (Date.now() < noClickUntil && t.closest('.kcard')) { e.preventDefault(); e.stopPropagation(); return; }
    if (t.closest('[data-add-prospect]')) { e.preventDefault(); openAddProspect(); return; }
    const m = t.closest<HTMLElement>('[data-card-menu]');
    if (m) { e.preventDefault(); openMenu(m.dataset.cardMenu!); return; }
    const mv = t.closest<HTMLElement>('[data-card-move]'), ed = t.closest<HTMLElement>('[data-card-edit]'), dl = t.closest<HTMLElement>('[data-card-del]');
    if (mv) { const f = find(mv.dataset.cardMove!); if (f) openMenu(mv.dataset.cardMove!, BOARDS[f.kind].flatMap((c) => c.drop)); return; }
    if (ed) { openEdit(ed.dataset.cardEdit!); return; }
    if (dl) { openDelete(dl.dataset.cardDel!); return; }
    const rs = t.closest<HTMLElement>('[data-resolve]');
    if (rs) {
      void save({ key: rs.dataset.key!, op: 'resolve', pick: rs.dataset.resolve! }, rs.dataset.resolve === 'mine' ? 'Kept your change.' : 'Back to the brief.', 'Not saved');
    }
  }, true);

  // ---------- drag: pointer events (mouse and touch), no library ----------
  let drag: null | { key: string; el: HTMLElement; ghost: HTMLElement | null; x: number; y: number; id: number; lifted: boolean; timer: number; over: HTMLElement | null; touch: boolean } = null;
  let noClickUntil = 0;
  const colAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('.kcol[data-col], .stage-pills [data-col]') ?? null;
  function lift() {
    if (!drag || drag.lifted) return;
    drag.lifted = true;
    const r = drag.el.getBoundingClientRect();
    const g = drag.el.cloneNode(true) as HTMLElement;
    g.classList.add('ghost');
    g.setAttribute('aria-hidden', 'true');
    g.style.width = `${r.width}px`;
    g.style.left = `${r.left}px`;
    g.style.top = `${r.top}px`;
    document.body.append(g);
    drag.ghost = g;
    drag.el.classList.add('lifting');
    document.body.classList.add('dragging');
    if (drag.touch) navigator.vibrate?.(10);
    say('Picked up. Drop it on a column.');
  }
  function end(drop: boolean) {
    if (!drag) return;
    const d = drag;
    drag = null;
    clearTimeout(d.timer);
    d.ghost?.remove();
    d.el.classList.remove('lifting');
    document.body.classList.remove('dragging');
    d.over?.classList.remove('drop-on');
    if (!d.lifted) return;
    noClickUntil = Date.now() + 400;
    const f = find(d.key);
    if (!drop || !d.over || !f) { say('Move cancelled.'); return; }
    const col = BOARDS[f.kind].find((c) => c.id === d.over!.dataset.col);
    if (!col || col.statuses.includes(statusOf(f.row))) { say('Move cancelled.'); return; }
    if (col.drop.length > 1) openMenu(d.key, col.drop);
    else moveTo(d.key, col.drop[0]);
  }
  document.addEventListener('pointerdown', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.board .kcard');
    if (!card || e.button !== 0 || (e.target as HTMLElement).closest('.kmenu')) return;
    const touch = e.pointerType !== 'mouse';
    drag = { key: card.dataset.card!, el: card, ghost: null, x: e.clientX, y: e.clientY, id: e.pointerId, lifted: false, timer: 0, over: null, touch };
    if (touch) drag.timer = window.setTimeout(lift, 300);
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.lifted) {
      if (drag.touch) { if (Math.hypot(dx, dy) > 10) end(false); return; } // a scroll, not a press
      if (Math.hypot(dx, dy) < 6) return;
      lift();
    }
    e.preventDefault();
    drag.ghost!.style.transform = `translate(${dx}px,${dy}px) rotate(1.5deg)`;
    const over = colAt(e.clientX, e.clientY);
    if (over !== drag.over) { drag.over?.classList.remove('drop-on'); over?.classList.add('drop-on'); drag.over = over; }
  });
  document.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) end(true); });
  document.addEventListener('pointercancel', () => end(false));
  // while a touch drag is live the page must not scroll; before the long-press it may
  document.addEventListener('touchmove', (e) => { if (drag?.lifted) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });

  // ---------- keyboard: Space lifts the focused card, arrows move between columns, Space drops ----------
  let kb: null | { key: string; col: number } = null;
  document.addEventListener('keydown', (e) => {
    const hit = e.target as HTMLElement;
    if (hit.closest('.kmenu, button')) return;
    const link = hit.closest<HTMLElement>('.board .kcard');
    if (!link || document.querySelector('dialog[open]')) return;
    const key = link.dataset.card!, f = find(key);
    if (!f) return;
    const cols = BOARDS[f.kind];
    const mark = (i: number) => { for (const c of document.querySelectorAll('.kcol')) c.classList.toggle('drop-on', !!kb && (c as HTMLElement).dataset.col === cols[i].id); };
    if (e.key === ' ' && !kb) { e.preventDefault(); kb = { key, col: cols.indexOf(columnOf(f.kind, statusOf(f.row))!) }; link.classList.add('lifting'); mark(kb.col); say(`Picked up ${nameOf(f.row)}. Arrows pick a column, Space drops, Escape cancels.`); return; }
    if (!kb || kb.key !== key) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      kb.col = Math.max(0, Math.min(cols.length - 1, kb.col + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1)));
      mark(kb.col);
      say(`${cols[kb.col].label}, column ${kb.col + 1} of ${cols.length}.`);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const c = cols[kb.col];
      kb = null; mark(0); link.classList.remove('lifting');
      if (c.statuses.includes(statusOf(f.row))) { say(`${nameOf(f.row)} stays in ${c.label}.`); return; }
      if (c.drop.length > 1) openMenu(key, c.drop); else moveTo(key, c.drop[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      kb = null; mark(0); link.classList.remove('lifting');
      say('Move cancelled.');
    }
  }, true);
  document.addEventListener('focusout', (e) => { if (kb && (e.target as HTMLElement).closest('.kcard')?.getAttribute('data-card') === kb.key) { kb = null; document.querySelectorAll('.drop-on, .lifting').forEach((x) => x.classList.remove('drop-on', 'lifting')); } });

  return { openMenu, openEdit, openDelete, openAddProspect };
}
