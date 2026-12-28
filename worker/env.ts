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
  /** 3.9.1 activation, optional secret: Stripe webhook signing secret.
   *  Absent = /api/stripe/webhook answers 503 configured:false and accepts
   *  nothing unsigned. Set only through the secure secret flow. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** Optional secret: HMAC SHA-256 secret for POST /api/applications/intake.
   *  Absent = endpoint answers 503 configured:false and accepts nothing unsigned. */
  APPLICATIONS_INTAKE_SECRET?: string;
  /** 3.9.1 activation, optional var: CRM storage mode off|dual|cutover.
   *  Unset defaults to dual; off is the rollback (dashboard untouched). */
  CRM_STORAGE_MODE?: string;
  /** 3.9.1 activation, optional: Signal attachment binary storage.
   *  Until one is bound, attachments are metadata only and say so. */
  SIGNAL_ATTACHMENTS_KV?: KVNamespace;
  SIGNAL_ATTACHMENTS_R2?: R2Bucket;
}
