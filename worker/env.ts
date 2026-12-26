import type { OfficeState } from './office-state';

export interface Env {
  OFFICE: DurableObjectNamespace<OfficeState>;
  ASSETS: Fetcher;
  // Secrets. Set with `wrangler secret put`, or .dev.vars locally. Never in git.
  SITE_PASSWORD?: string;
  SESSION_SECRET?: string;
  STATUS_TOKEN?: string;
  /** 2.0, optional: base32 TOTP secret. When set, the dashboard step-up also asks for a code. */
  TOTP_SECRET?: string;
  /** 2.0, optional: SHA-256 hashes of the one-time recovery codes, comma separated. */
  TOTP_RECOVERY?: string;
  /** 2.0, optional: per-bot tokens, "<botId>=<token>" per line or comma. */
  BOT_TOKENS?: string;
  /** 2.0, optional var: "1" turns the shared token off for /api/status. */
  REQUIRE_BOT_TOKENS?: string;
  SNAPSHOT_KV?: KVNamespace;
  AUTOMATION_KILL_SWITCH?: string;
}
