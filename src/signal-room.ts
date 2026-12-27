// Signal Room (3.9.0, preview): private Messages for Marco, Iggy, Killua.
// One room, three members, nothing leaves it. Receipts are per member
// (sent -> delivered -> read), pinned messages stay on top, attachments
// are metadata-validated before they ever upload, search covers body,
// sender, and attachment names. Sample surface first; production wiring
// rides the same Durable Object as CRM (docs/SIGNAL-ROOM.md).
export const SIGNAL_MEMBERS = [
  { id: 'marco', name: 'Marco', role: 'Owner' },
  { id: 'iggy', name: 'Iggy', role: 'CEO' },
  { id: 'killua', name: 'Killua', role: 'Lead Dispatcher' },
] as const;
export type MemberId = (typeof SIGNAL_MEMBERS)[number]['id'];
export type Receipt = 'sent' | 'delivered' | 'read';
export interface Attachment { name: string; kind: 'image' | 'doc' | 'sheet' | 'other'; sizeKb: number }
export interface SignalMessage {
  id: string; from: MemberId; body: string; at: string;
  pinned: boolean; attachments: Attachment[];
  receipts: Record<MemberId, Receipt>;
}
export interface SignalRoom { members: typeof SIGNAL_MEMBERS; messages: SignalMessage[] }

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export const emptyRoom = (): SignalRoom => ({ members: SIGNAL_MEMBERS, messages: [] });

/** Attachment guard: name capped, size capped, kind derived from extension.
    Runs before upload in production; sample chips carry metadata only. */
export const ATTACHMENT_MAX_KB = 10240;
export function validateAttachment(name: string, sizeKb: number): Attachment {
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new Error('attachment needs a name');
  if (!(sizeKb > 0) || sizeKb > ATTACHMENT_MAX_KB) throw new Error('attachment over 10 MB');
  const ext = clean.split('.').pop()?.toLowerCase() ?? '';
  const kind = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) ? 'image'
    : ['pdf', 'doc', 'docx', 'md', 'txt'].includes(ext) ? 'doc'
    : ['csv', 'xls', 'xlsx'].includes(ext) ? 'sheet' : 'other';
  return { name: clean, kind, sizeKb: Math.round(sizeKb) };
}

/** Post: sender receipt is read, others start delivered (room is private
    and always-on; read only when they actually open it). Body capped. */
export function postMessage(room: SignalRoom, from: MemberId, body: string, at: string,
  attachments: Attachment[] = []): SignalRoom {
  const text = body.trim().slice(0, 2000);
  if (!text && !attachments.length) throw new Error('empty message');
  const n = clone(room);
  const receipts = Object.fromEntries(SIGNAL_MEMBERS.map(m =>
    [m.id, m.id === from ? 'read' : 'delivered'])) as Record<MemberId, Receipt>;
  n.messages.push({ id: `msg-${n.messages.length + 1}`, from, body: text, at,
    pinned: false, attachments: attachments.map(a => validateAttachment(a.name, a.sizeKb)), receipts });
  return n;
}
/** Opening the room reads everything addressed to you. Idempotent. */
export function markRead(room: SignalRoom, member: MemberId): SignalRoom {
  const n = clone(room);
  for (const m of n.messages) if (m.from !== member) m.receipts[member] = 'read';
  return n;
}
export const unreadCount = (room: SignalRoom, member: MemberId) =>
  room.messages.filter(m => m.from !== member && m.receipts[member] !== 'read').length;
/** Receipt line for one message, from the sender's point of view. */
export function receiptSummary(room: SignalRoom, messageId: string): string {
  const m = room.messages.find(x => x.id === messageId);
  if (!m) return '';
  const others = SIGNAL_MEMBERS.filter(x => x.id !== m.from);
  const read = others.filter(x => m.receipts[x.id] === 'read').map(x => x.name);
  if (read.length === others.length) return `Read by ${read.join(' and ')}`;
  if (read.length) return `Read by ${read.join(', ')} · delivered to ${others.filter(x => m.receipts[x.id] !== 'read').map(x => x.name).join(', ')}`;
  return 'Delivered';
}
/** Pin toggle. Pinned list is newest first; unpinning keeps the message. */
export function togglePin(room: SignalRoom, messageId: string): SignalRoom {
  const n = clone(room);
  const m = n.messages.find(x => x.id === messageId);
  if (m) m.pinned = !m.pinned;
  return n;
}
export const pinnedMessages = (room: SignalRoom) =>
  room.messages.filter(m => m.pinned).slice().reverse();
/** Search body, sender name, attachment names. Every word must match. */
export function searchRoom(room: SignalRoom, query: string): SignalMessage[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return room.messages;
  return room.messages.filter(m => {
    const hay = [m.body, SIGNAL_MEMBERS.find(x => x.id === m.from)?.name ?? '',
      ...m.attachments.map(a => a.name)].join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
