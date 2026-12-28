// Single source of version truth (3.10.1).
//
// APP_VERSION is the deployed app release. It must equal package.json
// "version" (which Vite injects as __APP_VERSION__ for the About panel);
// scripts/test-version.mjs fails the suite if they drift, and /api/health
// reports it as both `version` and `appVersion`.
//
// SCHEMA_VERSION is the Durable Object SQLite schema stamp, NOT the app
// version. It only moves when migrate() actually changes the schema.
// Last schema change: 3.10.2 applications queue (applications table).
export const APP_VERSION = '3.10.1';
export const SCHEMA_VERSION = '3.10.2';
