// 3.4.6: unified Messages & Sent history model. Pure, zero DOM, shared by the
// Dashboard Messages view, counts, and unit tests (scripts/test-messages.mjs).
//
// Fixes the live leak where standalone message_send records (prospect:<id>, job:<id>,
// or sends when snapshot.communications is empty) were invisible after reload and
// showed "All 0" in the Messages tab. Distinguishes draft, approved, log-as-sent,
// actually-sent, and reply honestly, with filtering, sorting, and 10/page pagination.
import type { Communication, DashboardResponse, DashboardSnapshot } from './dashboard-model.ts';
import type { MessageSend } from './ops.ts';

export const MESSAGE_STATUS_KINDS = ['draft', 'approved', 'log-as-sent', 'actually-sent', 'reply'] as const;
export type MessageStatusKind = (typeof MESSAGE_STATUS_KINDS)[number];

export const MESSAGE_STATUS_LABELS: Record<MessageStatusKind, string> = {
  draft: 'Draft',
  approved: 'Approved',
  'log-as-sent': 'Log-as-sent',
  'actually-sent': 'Actually sent',
  reply: 'Reply',
};

export type MessageTone = 'plain' | 'warn' | 'alert' | 'ok' | 'info';

export interface MessageRecord {
  id: string;
  source: 'comm' | 'send';
  key: string;
  prospectKey: string | null;
  recipient: string;
  title: string;
  copy: string | null;
  channel: string;
  statusKind: MessageStatusKind;
  statusLabel: string;
  tone: MessageTone;
  sentDate: string | null;
  timestamp: number;
  outcome: string | null;
  replyDue: string | null;
  followupReason: string | null;
  searchText?: string;
  test: boolean;
  comm: Communication | null;
  send: MessageSend | null;
}

export interface MessageFilterOptions {
  prospect?: string;
  channel?: string;
  date?: string;
  status?: string;
  query?: string;
  today: string;
}

export interface MessagePageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  start: number;
  end: number;
  hasPrev: boolean;
  hasNext: boolean;
  pageNumbers: number[];
}

const dayToMs = (day: string | null | undefined): number => {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0;
  const ms = Date.parse(`${day}T12:00:00Z`);
  return Number.isFinite(ms) ? ms : 0;
};

const addDaysUtc = (day: string, delta: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};

const norm = (s: string | null | undefined): string => (s ?? '').trim().toLowerCase();

function sendStatusMeta(send: MessageSend): { statusKind: MessageStatusKind; statusLabel: string; tone: MessageTone; defaultOutcome: string } {
  const kind = send.sendKind ?? 'log-as-sent';
  if (kind === 'actually-sent') {
    return { statusKind: 'actually-sent', statusLabel: 'Actually sent', tone: 'ok', defaultOutcome: 'Awaiting reply' };
  }
  if (kind === 'reply') {
    return { statusKind: 'reply', statusLabel: 'Reply logged', tone: 'ok', defaultOutcome: 'Replied' };
  }
  return { statusKind: 'log-as-sent', statusLabel: "Logged as sent (doesn't send)", tone: 'info', defaultOutcome: 'Awaiting reply' };
}

function templateLabel(id: string | null | undefined): string {
  if (id === 'follow-up') return 'Follow-up message';
  if (id === 'proposal-sent') return 'Proposal sent note';
  if (id === 'check-in') return 'Check-in note';
  return 'Logged message';
}

export function buildMessageRecords(
  s: DashboardSnapshot,
  res: DashboardResponse | null | undefined,
  showTest: boolean,
): { records: MessageRecord[]; realCount: number; sampleCount: number; hiddenSampleCount: number } {
  const prospectsByKey = new Map(s.prospects.map((p) => [`prospect:${p.id}`, p]));
  const prospectsByName = new Map(s.prospects.map((p) => [norm(p.name), p]));
  const testProspectKeys = new Set(s.prospects.filter((p) => p.test).map((p) => `prospect:${p.id}`));
  const jobsById = new Map((res?.jobs ?? []).map((j) => [j.job.id, j]));
  const testJobKeys = new Set(
    (res?.jobs ?? [])
      .filter((j) => j.job.test === true || (j.job.prospectKey && testProspectKeys.has(j.job.prospectKey)))
      .map((j) => `job:${j.job.id}`),
  );
  const testCommKeys = new Set(s.communications.filter((c) => c.test).map((c) => `comm:${c.id}`));

  const foundingKeys = new Set<string>();
  for (const pr of res?.proposals ?? []) if (pr.founding) { foundingKeys.add(pr.prospectKey); foundingKeys.add(norm(pr.company || pr.clientName)); }
  const repliedKeys = new Set<string>();
  for (const t of res?.taps ?? []) {
    if (!t.undoneAt && t.kind === 'replied') repliedKeys.add(t.key);
  }

  const sends = res?.ops?.sends ?? [];
  const sendsByCommKey = new Map<string, MessageSend[]>();
  for (const send of sends) {
    if (send.key.startsWith('comm:')) {
      const arr = sendsByCommKey.get(send.key) ?? [];
      arr.push(send);
      sendsByCommKey.set(send.key, arr);
    }
  }
  for (const arr of sendsByCommKey.values()) {
    arr.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  }

  const records: MessageRecord[] = [];
  let hiddenSampleCount = 0;
  const joinedSendIds = new Set<number>();

  for (const c of s.communications) {
    const key = `comm:${c.id}`;
    const linkedSends = sendsByCommKey.get(key) ?? [];
    if (c.test && !showTest && linkedSends.length === 0) {
      hiddenSampleCount++;
      continue;
    }
    const latestSend = linkedSends[0] ?? null;
    if (latestSend) joinedSendIds.add(latestSend.id);

    const matchedProspect = c.who ? prospectsByName.get(norm(c.who)) ?? null : null;
    let statusKind: MessageStatusKind = 'draft';
    let statusLabel: string = c.status;
    let tone: MessageTone = 'plain';
    if (repliedKeys.has(key) || latestSend?.sendKind === 'reply' || c.logged === 'replied') {
      statusKind = 'reply';
      statusLabel = c.logged === 'replied' ? 'Replied' : 'Reply logged';
      tone = 'ok';
    } else if (c.status === "Awaiting Marco's approval") {
      statusKind = 'draft';
      tone = 'warn';
    } else if (c.status === 'Draft prepared') {
      statusKind = 'draft';
      tone = 'plain';
    } else if (c.status === 'Approved') {
      statusKind = 'approved';
      tone = 'ok';
    } else if (latestSend?.sendKind === 'actually-sent') {
      statusKind = 'actually-sent';
      statusLabel = 'Actually sent';
      tone = 'ok';
    } else if (c.status === 'Follow-up required') {
      statusKind = 'log-as-sent';
      tone = 'alert';
    } else {
      statusKind = 'log-as-sent';
      statusLabel = latestSend ? "Logged as sent (doesn't send)" : 'Sent';
      tone = 'info';
    }

    const timestamp = latestSend?.createdAt ?? (dayToMs(c.updated) || 0);
    records.push({
      id: key,
      source: 'comm',
      key,
      prospectKey: matchedProspect ? `prospect:${matchedProspect.id}` : null,
      recipient: latestSend?.recipient || c.who || 'Unknown',
      title: c.title,
      copy: latestSend?.body ?? null,
      channel: latestSend?.channel ?? c.channel ?? '',
      statusKind,
      statusLabel,
      tone,
      sentDate: latestSend?.sentDate ?? (c.status === 'Sent' ? c.updated : null),
      timestamp,
      outcome: latestSend?.outcome ?? (c.status === 'Follow-up required' ? 'Follow-up required' : repliedKeys.has(key) ? 'Replied' : latestSend ? 'Awaiting reply' : null),
      replyDue: matchedProspect?.nextStepDue ?? latestSend?.replyDue ?? null,
      followupReason: matchedProspect?.nextStepDue ? 'Prospect next-step date' : latestSend?.replyDue ? '+3 business days after outreach' : null,
      searchText: foundingKeys.has(matchedProspect ? `prospect:${matchedProspect.id}` : '') || foundingKeys.has(norm(c.who)) ? 'founding founding spot $400 discovery' : '',
      test: c.test || Boolean(matchedProspect?.test),
      comm: c,
      send: latestSend,
    });
  }

  for (const send of sends) {
    if (joinedSendIds.has(send.id)) continue;
    const isTest = testCommKeys.has(send.key) || testProspectKeys.has(send.key) || testJobKeys.has(send.key);

    let prospectKey: string | null = null;
    let recipient = send.recipient ?? '';
    let title = templateLabel(send.template);

    if (send.key.startsWith('prospect:')) {
      prospectKey = send.key;
      const p = prospectsByKey.get(send.key);
      if (!recipient) recipient = p?.name ?? send.key.slice(9);
      title = p ? `${templateLabel(send.template)} · ${p.name}` : templateLabel(send.template);
    } else if (send.key.startsWith('job:')) {
      const jobId = Number(send.key.slice(4));
      const full = jobsById.get(jobId);
      if (full) {
        prospectKey = full.job.prospectKey ?? null;
        if (!recipient) recipient = full.job.client;
        title = `${templateLabel(send.template)} · Job #${full.job.id}`;
      } else {
        if (!recipient) recipient = `Job #${jobId}`;
        title = `${templateLabel(send.template)} · Job #${jobId}`;
      }
    } else if (send.key.startsWith('comm:')) {
      const comm = s.communications.find((x) => `comm:${x.id}` === send.key);
      if (!recipient) recipient = comm?.who ?? comm?.title ?? send.key.slice(5);
      title = comm?.title ?? templateLabel(send.template);
      if (comm?.who) {
        const p = prospectsByName.get(norm(comm.who));
        if (p) prospectKey = `prospect:${p.id}`;
      }
    }

    const meta = sendStatusMeta(send);
    const linkedProspect = prospectKey ? prospectsByKey.get(prospectKey) : undefined;
    records.push({
      id: `send:${send.id}`,
      source: 'send',
      key: send.key,
      prospectKey,
      recipient: recipient || send.key,
      title,
      copy: send.body ?? null,
      channel: send.channel,
      statusKind: meta.statusKind,
      statusLabel: meta.statusLabel,
      tone: meta.tone,
      sentDate: send.sentDate,
      timestamp: send.createdAt || dayToMs(send.sentDate),
      outcome: send.outcome ?? meta.defaultOutcome,
      replyDue: meta.statusKind === 'reply' ? null : linkedProspect?.nextStepDue ?? send.replyDue,
      followupReason: meta.statusKind === 'reply' ? null : linkedProspect?.nextStepDue ? 'Prospect next-step date' : '+3 business days after outreach',
      searchText: foundingKeys.has(prospectKey ?? '') || foundingKeys.has(norm(recipient)) ? 'founding founding spot $400 discovery' : '',
      test: isTest,
      comm: null,
      send,
    });
  }

  const sampleCount = records.filter((r) => r.test).length;
  const realCount = records.length - sampleCount;
  return { records, realCount, sampleCount, hiddenSampleCount };
}

export function filterMessages(records: readonly MessageRecord[], opts: MessageFilterOptions): MessageRecord[] {
  const prospectQ = norm(opts.prospect);
  const channelQ = norm(opts.channel);
  const statusQ = (opts.status ?? '').trim();
  const dateQ = (opts.date ?? '').trim();
  const words = norm(opts.query).split(/\s+/).filter(Boolean);
  const cutoff7 = addDaysUtc(opts.today, -6);
  const cutoff30 = addDaysUtc(opts.today, -29);

  return records.filter((r) => {
    if (prospectQ && r.prospectKey?.toLowerCase() !== prospectQ && norm(r.recipient) !== prospectQ) return false;
    if (channelQ && norm(r.channel) !== channelQ) return false;
    if (statusQ) {
      // Multi-select: comma-joined kinds (legacy single values still work).
      const wanted = statusQ.split(',').map((v) => v.trim()).filter(Boolean);
      const match = wanted.some((w) => (MESSAGE_STATUS_KINDS as readonly string[]).includes(w) ? r.statusKind === w : r.comm?.status === w);
      if (!match) return false;
    }
    if (dateQ) {
      const day = r.sentDate ?? r.comm?.updated ?? '';
      if (dateQ === 'today' && day !== opts.today) return false;
      if (dateQ === '7d' && (!day || day < cutoff7 || day > opts.today)) return false;
      if (dateQ === '30d' && (!day || day < cutoff30 || day > opts.today)) return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateQ) && day !== dateQ) return false;
    }
    if (words.length) {
      const hay = [r.recipient, r.title, r.copy ?? '', r.channel, r.outcome ?? '', r.statusLabel, r.sentDate ?? '', r.replyDue ?? '', r.searchText ?? '']
        .join('\n')
        .toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export function sortMessages(records: readonly MessageRecord[], sort: 'newest' | 'oldest' = 'newest'): MessageRecord[] {
  return [...records].sort((a, b) =>
    sort === 'oldest'
      ? a.timestamp - b.timestamp || a.id.localeCompare(b.id)
      : b.timestamp - a.timestamp || b.id.localeCompare(a.id),
  );
}

export function paginateMessages<T>(records: readonly T[], rawPage: number, pageSize = 10): MessagePageResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const total = records.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(rawPage || 1)));
  const startIdx = (page - 1) * safeSize;
  const items = records.slice(startIdx, startIdx + safeSize);
  const start = total === 0 ? 0 : startIdx + 1;
  const end = total === 0 ? 0 : startIdx + items.length;
  const pageNumbers: number[] = [];
  for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
  return {
    items,
    page,
    pageSize: safeSize,
    total,
    totalPages,
    start,
    end,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    pageNumbers,
  };
}

// 3.4.18: one thread per client/project/customer. Display grouping only; records,
// counts, filters and exports keep working on the flat record list underneath.
export interface MessageThread {
  id: string;
  recipient: string;
  prospectKey: string | null;
  jobKey: string | null;
  /** newest first */
  records: MessageRecord[];
  latest: MessageRecord;
  channels: string[];
  test: boolean;
}

export function threadKeyOf(r: MessageRecord): string {
  if (r.prospectKey) return r.prospectKey;
  if (r.key.startsWith('job:')) return r.key;
  return `recipient:${norm(r.recipient) || r.key}`;
}

export function groupMessageThreads(records: readonly MessageRecord[]): MessageThread[] {
  const byKey = new Map<string, MessageRecord[]>();
  for (const r of records) {
    const k = threadKeyOf(r);
    const arr = byKey.get(k) ?? [];
    arr.push(r);
    byKey.set(k, arr);
  }
  const threads: MessageThread[] = [];
  for (const [id, recs] of byKey) {
    const sorted = sortMessages(recs, 'newest');
    const latest = sorted[0];
    threads.push({
      id,
      recipient: latest.recipient,
      prospectKey: latest.prospectKey ?? sorted.find((r) => r.prospectKey)?.prospectKey ?? null,
      jobKey: id.startsWith('job:') ? id : null,
      records: sorted,
      latest,
      channels: [...new Set(sorted.map((r) => r.channel).filter(Boolean))],
      test: sorted.every((r) => r.test),
    });
  }
  return threads.sort((a, b) => b.latest.timestamp - a.latest.timestamp || a.recipient.localeCompare(b.recipient));
}

export interface ThreadToolState { query?: string; status?: string; channel?: string; sort?: 'newest'|'oldest'; page?: number }
/** 3.4.19: tools inside one expanded thread, so a long client history never becomes one long scroll. */
export function threadPage(records: readonly MessageRecord[], tool: ThreadToolState = {}, pageSize = 5) {
  const q = norm(tool.query);
  const filtered = records.filter((r) =>
    (!tool.status || r.statusKind === tool.status) &&
    (!tool.channel || norm(r.channel) === norm(tool.channel)) &&
    (!q || [r.title, r.copy ?? '', r.channel, r.outcome ?? '', r.statusLabel, r.sentDate ?? ''].join('\n').toLowerCase().includes(q)));
  const sorted = sortMessages(filtered, tool.sort ?? 'oldest');
  return { ...paginateMessages(sorted, tool.page ?? 1, pageSize), filteredTotal: filtered.length };
}
