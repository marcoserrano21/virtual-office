// 3.10.0: Signal Room production Dashboard view (pure HTML builder).
// Wires into /api/signal/messages, /api/signal/read, /api/signal/messages/:id/pin,
// and /api/signal/attachments/:id. Zero hard-coded timestamps, single pin copy
// (no duplicate in list when pinned strip shows), honest receipts and attachment states.
import { SIGNAL_MEMBERS, type MemberId, type Receipt } from '../signal-room';

export interface SignalAttachmentApi {
  id: string;
  name: string;
  kind: string;
  sizeKb: number;
  storageKey: string | null;
  storageStatus: string;
}

export interface SignalMessageApi {
  id: string;
  clientId: string;
  from: MemberId;
  body: string;
  at: number;
  pinned: boolean;
  attachments: SignalAttachmentApi[];
  receipts: Record<MemberId, Receipt>;
}

export interface SignalRoomState {
  loading: boolean;
  loaded: boolean;
  slow: boolean;
  error: string;
  messages: SignalMessageApi[];
  unread: number;
  query: string;
  draft: string;
  sending: boolean;
  statusNote: string;
  formError: string;
}

export const SIGNAL_BODY_MAX = 2000;

export function emptySignalState(): SignalRoomState {
  return {
    loading: false,
    loaded: false,
    slow: false,
    error: '',
    messages: [],
    unread: 0,
    query: '',
    draft: '',
    sending: false,
    statusNote: '',
    formError: '',
  };
}

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FACE: Record<MemberId, string> = { marco: 'M', iggy: 'I', killua: 'K' };
const nameOf = (id: MemberId) => SIGNAL_MEMBERS.find((m) => m.id === id)?.name ?? id;

export function signalUnreadCount(messages: readonly SignalMessageApi[], member: MemberId = 'marco'): number {
  return messages.filter((m) => m.from !== member && m.receipts[member] !== 'read').length;
}

export function signalReceiptView(m: SignalMessageApi): { ticks: string; text: string } {
  const others = SIGNAL_MEMBERS.filter((x) => x.id !== m.from);
  const read = others.filter((x) => m.receipts[x.id] === 'read').map((x) => x.name);
  const delivered = others.filter((x) => m.receipts[x.id] !== 'read').map((x) => x.name);
  if (read.length === others.length && others.length > 0) {
    return { ticks: '✓✓', text: `Read by ${read.join(' and ')}` };
  }
  if (read.length > 0) {
    return { ticks: '✓✓', text: `Read by ${read.join(', ')} · delivered to ${delivered.join(', ')}` };
  }
  return { ticks: '✓', text: 'Delivered' };
}

export function filterSignalMessages(messages: readonly SignalMessageApi[], query: string): SignalMessageApi[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...messages];
  return messages.filter((m) => {
    const hay = [m.body, nameOf(m.from), ...m.attachments.map((a) => a.name)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

function attachmentChip(a: SignalAttachmentApi): string {
  const icon = a.kind === 'image' ? '▦' : a.kind === 'sheet' ? '▤' : '▧';
  const size = `${a.sizeKb} KB`;
  if (a.storageKey) {
    return `<a class="signal-attach is-download" href="/api/signal/attachments/${esc(a.id)}" download><span class="signal-att-ic" aria-hidden="true">${icon}</span><span class="signal-att-name">${esc(a.name)}</span><span class="signal-att-size">${esc(size)}</span><span class="signal-att-state">Download</span></a>`;
  }
  const blocked = a.storageStatus === 'blocked-no-storage';
  const stateLabel = blocked ? 'Storage pending' : 'Metadata only';
  const reason = blocked
    ? 'Attachment storage is not bound yet (R2/KV activation pending).'
    : 'Attachment metadata is saved; binary upload is not wired yet.';
  return `<button type="button" class="signal-attach is-blocked" disabled aria-disabled="true" title="${esc(reason)}"><span class="signal-att-ic" aria-hidden="true">${icon}</span><span class="signal-att-name">${esc(a.name)}</span><span class="signal-att-size">${esc(size)}</span><span class="signal-att-state">${esc(stateLabel)}</span></button>`;
}

function messageCard(m: SignalMessageApi, fmtTimeFn: (ms: number) => string): string {
  const rc = signalReceiptView(m);
  const ts = Number.isFinite(m.at) && m.at > 0 ? fmtTimeFn(m.at) : 'Time unknown';
  return `<article class="signal-msg${m.pinned ? ' pinned' : ''}" data-signal-msg="${esc(m.id)}">
    <span class="signal-face" aria-hidden="true">${FACE[m.from]}</span>
    <div class="signal-body">
      <div class="signal-meta">
        <strong>${esc(nameOf(m.from))}</strong>
        <time class="signal-time"${m.at > 0 ? ` datetime="${new Date(m.at).toISOString()}"` : ''}>${esc(ts)}</time>
        <button type="button" class="signal-pin" data-signal-pin="${esc(m.id)}" aria-pressed="${m.pinned}">${m.pinned ? 'Pinned' : 'Pin'}</button>
      </div>
      <p class="signal-text">${esc(m.body)}</p>
      ${m.attachments.map(attachmentChip).join('')}
      <p class="signal-receipt"><span aria-hidden="true">${rc.ticks}</span> ${esc(rc.text)}</p>
    </div>
  </article>`;
}

export function signalRoomHtml(state: SignalRoomState, fmtTimeFn: (ms: number) => string): string {
  const head = `<div class="signal-head">
    <div class="signal-members">${SIGNAL_MEMBERS.map((m) => `<span class="signal-member"><span class="signal-face small" aria-hidden="true">${FACE[m.id]}</span><span>${esc(m.name)}</span><span class="signal-role">${esc(m.role)}</span></span>`).join('')}</div>
    <div class="signal-head-acts">
      <span class="signal-unread" aria-live="polite">${state.unread ? `${state.unread} unread` : 'All read'}</span>
      <button type="button" class="btn btn-sm" data-signal-read${state.unread ? '' : ' disabled'}>Mark read</button>
    </div>
  </div>`;

  if (state.loading && !state.loaded) {
    return `<section class="card card-pad signal-room" aria-label="Signal Room" aria-busy="true" role="status">
      ${head}
      <div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div>
      <div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div>
      <p class="note sk-slow"${state.slow ? '' : ' hidden'}>Taking longer than usual…</p>
    </section>`;
  }

  if (state.error && !state.loaded) {
    return `<section class="card card-pad signal-room" aria-label="Signal Room">
      ${head}
      <div class="empty">
        <p class="empty-title">Couldn\u2019t load Signal Room</p>
        <p>${esc(state.error)}</p>
        <div class="empty-cta"><button type="button" class="btn btn-sm btn-primary" data-signal-retry>Try again</button></div>
      </div>
    </section>`;
  }

  const hits = filterSignalMessages(state.messages, state.query);
  const pins = state.query ? [] : hits.filter((m) => m.pinned).slice().reverse();
  const mainList = state.query ? hits : hits.filter((m) => !m.pinned);

  const searchRow = `<div class="signal-search-row">
    <label class="field signal-search">
      <span class="sr-only">Search Signal Room</span>
      <input id="signal-search" type="search" placeholder="Search messages, sender, or attachment" autocomplete="off" value="${esc(state.query)}" />
    </label>
    ${state.query ? '<button type="button" class="btn btn-sm" data-signal-clear-search>Clear</button>' : ''}
  </div>`;

  const pinnedHtml = pins.length
    ? `<div class="signal-pinned" aria-label="Pinned messages"><p class="signal-pinned-title">Pinned (${pins.length})</p>${pins.map((m) => messageCard(m, fmtTimeFn)).join('')}</div>`
    : '';

  let listHtml = '';
  if (!state.messages.length) {
    listHtml = `<div class="empty"><p class="empty-title">No messages in Signal Room yet</p><p>Write a note to Iggy and Killua below.</p></div>`;
  } else if (!hits.length) {
    listHtml = `<div class="empty"><p class="empty-title">No messages match</p><p>Try another word or clear the search.</p><div class="empty-cta"><button type="button" class="btn btn-sm" data-signal-clear-search>Clear search</button></div></div>`;
  } else if (mainList.length) {
    listHtml = `<div class="signal-list" aria-label="Messages">${mainList.map((m) => messageCard(m, fmtTimeFn)).join('')}</div>`;
  }

  const capLen = state.draft.length;
  const capWarn = capLen >= SIGNAL_BODY_MAX ? `${SIGNAL_BODY_MAX}-character limit reached`
    : capLen >= 1800 ? `${capLen} / ${SIGNAL_BODY_MAX}` : '';

  const compose = `<form class="signal-compose" id="signal-form" novalidate>
    <div class="signal-compose-row">
      <label class="sr-only" for="signal-input">Message as Marco</label>
      <textarea id="signal-input" rows="2" maxlength="${SIGNAL_BODY_MAX}" placeholder="Message Iggy and Killua…" aria-describedby="signal-cap signal-err">${esc(state.draft)}</textarea>
      <button type="submit" class="btn btn-primary" id="signal-send">Send</button>
    </div>
    <div class="signal-compose-meta">
      <span id="signal-cap" class="signal-cap${capLen >= 1800 ? ' is-warn' : ''}" aria-live="polite">${esc(capWarn)}</span>
      <p id="signal-err" class="form-err" role="alert" aria-live="assertive">${esc(state.formError)}</p>
    </div>
  </form>`;

  const note = state.statusNote ? `<p class="note signal-status" role="status" aria-live="polite">${esc(state.statusNote)}</p>` : '';

  return `<section class="card card-pad signal-room" aria-label="Signal Room">
    ${head}
    ${searchRow}
    ${state.error ? `<p class="form-err" role="alert">${esc(state.error)}</p>` : ''}
    ${note}
    ${pinnedHtml}
    ${listHtml}
    ${compose}
  </section>`;
}
