// 3.2: ops tables. Additive only: ops_kv (snoozes, reviewed marks, notification
// reads, the runner heartbeat as JSON) and message_send (Marco's own send
// records). A sync never touches them; older code ignores them; rollback is
// safe because nothing existing is altered.
import { replyDueFor, SEND_KINDS, type MessageSend, type OpsAction, type OpsState, type RunnerStatus, type SendInput, type SendKind } from '../src/ops';
import type { Q } from './tap-store';
import { emptyAutomation, evaluateAutomation, type AutomationInputs, type AutomationState } from '../src/automation';

export function ensureOpsSchema(q: Q): void {
  q(`CREATE TABLE IF NOT EXISTS ops_kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  q(`CREATE TABLE IF NOT EXISTS message_send (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_key TEXT NOT NULL,
    channel TEXT NOT NULL,
    sent_date TEXT NOT NULL,
    reply_due TEXT NOT NULL,
    template TEXT,
    created_at INTEGER NOT NULL
  )`);
  q(`CREATE INDEX IF NOT EXISTS message_send_item ON message_send (item_key, id DESC)`);
  // 3.4.6 additive: exact logged copy, resolved recipient, send kind and outcome.
  const sendCols = (q(`PRAGMA table_info(message_send)`) as { name: string }[]).map((c) => c.name);
  for (const col of ['body', 'recipient', 'send_kind', 'outcome']) {
    if (!sendCols.includes(col)) q(`ALTER TABLE message_send ADD COLUMN ${col} TEXT`);
  }
}

const getJson = <T>(q: Q, key: string, fallback: T): T => {
  const row = (q(`SELECT value FROM ops_kv WHERE key = ?`, key) as { value: string }[])[0];
  if (!row) return fallback;
  try { return JSON.parse(row.value) as T; } catch { return fallback; }
};
const setJson = (q: Q, key: string, value: unknown, now: number) =>
  q(`INSERT INTO ops_kv (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key, JSON.stringify(value), now);

/** Drop expired snoozes and cap the maps so they cannot grow without bound. */
function prune(map: Record<string, number>, now: number, keepFuture = false): Record<string, number> {
  const entries = Object.entries(map)
    .filter(([, v]) => typeof v === 'number' && (keepFuture ? v > now : true))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 500);
  return Object.fromEntries(entries);
}

export function readOps(q: Q, now: number): OpsState {
  const sends = (q(
    `SELECT id, item_key, channel, sent_date, reply_due, template, body, recipient, send_kind, outcome, created_at
     FROM message_send ORDER BY id DESC LIMIT 500`,
  ) as { id: number; item_key: string; channel: string; sent_date: string; reply_due: string; template: string | null; body: string | null; recipient: string | null; send_kind: string | null; outcome: string | null; created_at: number }[])
    .map((r): MessageSend => ({
      id: Number(r.id), key: r.item_key, channel: r.channel, sentDate: r.sent_date,
      replyDue: r.reply_due, template: r.template,
      body: r.body ?? null, recipient: r.recipient ?? null,
      sendKind: (r.send_kind && (SEND_KINDS as readonly string[]).includes(r.send_kind) ? r.send_kind : 'log-as-sent') as SendKind,
      outcome: r.outcome ?? null,
      createdAt: Number(r.created_at),
    }));
  return {
    snoozes: prune(getJson(q, 'snoozes', {}), now, true),
    reviewed: prune(getJson(q, 'reviewed', {}), now),
    notifRead: prune(getJson(q, 'notifRead', {}), now),
    sends,
    syncRequestedAt: getJson<number | null>(q, 'syncRequestedAt', null),
    runner: getJson<RunnerStatus | null>(q, 'runner', null),
    botTokens: null, // filled by the Worker from env; never stored, never a secret value
    automation: getJson<AutomationState>(q, 'automation', emptyAutomation()),
  };
}

export function applyOpsAction(q: Q, input: OpsAction, now: number): OpsState {
  if (input.action === 'snooze' || input.action === 'unsnooze') {
    const snoozes = prune(getJson(q, 'snoozes', {}), now, true);
    if (input.action === 'snooze') snoozes[input.key] = now + input.days * 86_400_000;
    else delete snoozes[input.key];
    setJson(q, 'snoozes', snoozes, now);
  } else if (input.action === 'reviewed') {
    const reviewed = prune(getJson(q, 'reviewed', {}), now);
    reviewed[input.key] = now;
    setJson(q, 'reviewed', reviewed, now);
  } else if (input.action === 'sync-request') {
    setJson(q, 'syncRequestedAt', now, now);
  } else {
    const read = prune(getJson(q, 'notifRead', {}), now);
    if (input.action === 'notif-read') read[input.key] = now;
    else for (const k of input.keys) read[k] = now;
    setJson(q, 'notifRead', read, now);
  }
  return readOps(q, now);
}

export function recordSend(q: Q, input: SendInput, now: number): MessageSend {
  const replyDue = replyDueFor(input.sentDate);
  const body = input.body ?? null;
  const recipient = input.recipient ?? null;
  const sendKind: SendKind = input.sendKind ?? 'log-as-sent';
  const outcome = input.outcome ?? null;
  const id = Number(q(
    `INSERT INTO message_send (item_key, channel, sent_date, reply_due, template, body, recipient, send_kind, outcome, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    input.key, input.channel, input.sentDate, replyDue, input.template, body, recipient, sendKind, outcome, now,
  )[0].id);
  return { id, key: input.key, channel: input.channel, sentDate: input.sentDate, replyDue, template: input.template, body, recipient, sendKind, outcome, createdAt: now };
}

export function recordHeartbeat(q: Q, beat: Omit<RunnerStatus, 'lastRunAt'>, now: number): RunnerStatus & { syncRequestedAt: number | null } {
  const runner: RunnerStatus = { ...beat, lastRunAt: now };
  setJson(q, 'runner', runner, now);
  // 3.3: hand any pending Sync now request to the runner, then clear it so
  // the dashboard stops saying "requested" once the box has seen it.
  const syncRequestedAt = getJson<number | null>(q, 'syncRequestedAt', null);
  if (syncRequestedAt) setJson(q, 'syncRequestedAt', null, now);
  return { ...runner, syncRequestedAt };
}

export function automationTick(q:Q,inp:AutomationInputs):AutomationState{
 const prev=getJson<AutomationState>(q,'automation',emptyAutomation());
 if(prev.killSwitch)return prev;
 if(prev.leaseUntil&&prev.leaseUntil>inp.now){const skipped={...prev,skippedDuplicates:prev.skippedDuplicates+1};setJson(q,'automation',skipped,inp.now);return skipped;}
 setJson(q,'automation',{...prev,leaseUntil:inp.now+120000},inp.now);
 const next=evaluateAutomation(prev,inp);setJson(q,'automation',next,inp.now);return next;
}
export function ackAutomationAlert(q:Q,id:string,now:number):AutomationState{
 const prev=getJson<AutomationState>(q,'automation',emptyAutomation());
 const next={...prev,alerts:prev.alerts.map(a=>a.id===id?{...a,ackedAt:now}:a)};setJson(q,'automation',next,now);return next;
}
export function recordBackup(q:Q,at:number,source:string):AutomationState{
 const prev=getJson<AutomationState>(q,'automation',emptyAutomation());
 const next={...prev,backupAt:at,backupSource:source};setJson(q,'automation',next,at);return next;
}
