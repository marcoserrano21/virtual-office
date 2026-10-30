import type { OfficeState } from './office-state';

export interface Env {
  OFFICE: DurableObjectNamespace<OfficeState>;
  ASSETS: Fetcher;
  // Secrets. Set with `wrangler secret put`, or .dev.vars locally. Never in git.
  SITE_PASSWORD?: string;
  SESSION_SECRET?: string;
  STATUS_TOKEN?: string;
}
