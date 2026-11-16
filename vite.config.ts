import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { TEAM, isActiveBot } from './src/team.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Demo build only: swap every real bot id in team.ts for a sample id, so none ship. */
function sampleIds(): Plugin {
  return {
    name: 'sample-bot-ids',
    enforce: 'pre',
    transform(code, id) {
      if (!/src[\\/]team\.ts$/.test(id)) return null;
      let n = 0;
      return { code: code.replace(UUID, () => `sample-${String(++n).padStart(2, '0')}`), map: null };
    },
  };
}

/** Bot count for index.html, counted from team.ts (every entry except Marco's lead entry). */
function botCount(): Plugin {
  const n = TEAM.filter(isActiveBot).length;
  return { name: 'bot-count', transformIndexHtml: (html) => html.replaceAll('%BOT_COUNT%', String(n)) };
}

// `vite build` makes the private office in dist/. `vite build --mode demo` makes the
// public sample-data demo in dist/demo/, served at /demo/.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: demo ? '/demo/' : '/',
    publicDir: demo ? false : 'public',
    plugins: demo ? [sampleIds(), botCount()] : [botCount()],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      // Written only by `npm run deploy`. Local builds show "Not deployed yet".
      __DEPLOYED_AT__: JSON.stringify(process.env.DEPLOYED_AT ?? ''),
    },
    build: {
      chunkSizeWarningLimit: 900,
      sourcemap: false,
      outDir: demo ? 'dist/demo' : 'dist',
      emptyOutDir: true,
      // 1.8.0: the private build has a second page, /dashboard. The public demo does not.
      rolldownOptions: demo ? undefined : { input: { main: 'index.html', dashboard: 'dashboard.html' } },
    },
  };
});
