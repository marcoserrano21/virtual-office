// Visible leader-tab polling: exactly one visible tab per surface talks to the
// Durable Object. Other tabs watch the lease locally (no network) and take over
// when the leader hides, closes, or its lease expires.
import { LEADER_CHECK_MS, claimLeadership, releaseLeadership } from './autosync';

export class PollLeader {
  private readonly key: string;
  private readonly id: string;
  private timer = 0;

  constructor(surface: string, id?: string) {
    this.key = `vo-poll-leader:${surface}`;
    this.id = id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.release();
    });
    addEventListener('pagehide', () => this.release());
  }

  private store() {
    try { return localStorage; } catch { return null; }
  }

  /** True when this visible tab may poll. Claims/renews the lease as a side effect. */
  isLeader(): boolean {
    if (document.visibilityState !== 'visible') { this.release(); return false; }
    return claimLeadership(this.store(), this.key, this.id, Date.now());
  }

  /** Keep the lease warm between 5-minute polls so followers do not steal it mid-cycle. */
  startHeartbeat(): void {
    if (this.timer) return;
    this.timer = window.setInterval(() => { if (document.visibilityState === 'visible') this.isLeader(); }, LEADER_CHECK_MS);
  }

  release(): void {
    releaseLeadership(this.store(), this.key, this.id);
  }
}
