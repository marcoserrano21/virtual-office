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

/** 3.10.0: Demo build only — rewrite private route exits to sample tour equivalents. */
function demoLinks(): Plugin {
  return {
    name: 'demo-links',
    transformIndexHtml(html) {
      return html
        .replace('class="hd-brand" href="/"', 'class="hd-brand" href="/demo/"')
        .replace('class="hd-btn hd-bell" href="/dashboard#alerts" aria-label="Alerts"', 'class="hd-btn hd-bell" href="/demo-ops#inbox" aria-label="Sample alerts"')
        .replace('id="founding-pill" class="pill founding-pill" href="/dashboard#scorecards"', 'id="founding-pill" class="pill founding-pill" href="/demo-ops#today"')
        .replace('id="founding-menu" class="menu-link" href="/dashboard#scorecards"', 'id="founding-menu" class="menu-link" href="/demo-ops#today"')
        .replace('<nav class="views" aria-label="Switch view"><a href="/" aria-current="page">Office</a><a href="/dashboard">Dashboard</a><a href="/invoicing">Invoicing</a></nav>', '<nav class="views" aria-label="Sample views"><a href="/demo/" aria-current="page">Sample office</a><a href="/demo-ops">Sample ops</a><a href="/demo-ops#invoicing">Sample invoicing</a></nav>')
        .replace('<div class="menu-mobile-nav"><a href="/" aria-current="page">Office</a><a href="/dashboard">Dashboard</a><a href="/invoicing">Invoicing</a></div>', '<div class="menu-mobile-nav"><a href="/demo/" aria-current="page">Sample office</a><a href="/demo-ops">Sample ops</a><a href="/demo-ops#invoicing">Sample invoicing</a></div>');
    },
  };
}

/** 2.3 Phase 3: the shared header's markup (src/site-head.html) goes into each page at build time. */
function siteHead(): Plugin {
  const tpl = readFileSync(new URL('./src/site-head.html', import.meta.url), 'utf8');
  const cur = ' aria-current="page"';
  return {
    name: 'site-head',
    transformIndexHtml: (html) => html
      .replace('<!--SITE_HEAD:office-->', tpl.replace('%OFFICE%', cur).replace('%DASH%', '').replace('%INV%', ''))
      .replace('<!--SITE_HEAD:dashboard-->', tpl.replace('%OFFICE%', '').replace('%DASH%', cur).replace('%INV%', ''))
      .replace('<!--SITE_HEAD:invoicing-->', tpl.replace('%OFFICE%', '').replace('%DASH%', '').replace('%INV%', cur)),
  };
}

/**
 * 1.8.0: index.html loads a small boot script that imports the scene (main.ts and three.js)
 * dynamically. Preload those chunks from the HTML so they download in parallel with boot,
 * not one round trip after it.
 */
function preloadScene(): Plugin {
  let base = '/';
  return {
    name: 'preload-scene',
    configResolved(c) { base = c.base; },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle, entry = ctx.chunk;
        if (!bundle || !entry) return html;
        const files = new Set<string>();
        const walk = (f: string) => {
          const c = bundle[f];
          if (!c || c.type !== 'chunk' || files.has(f)) return;
          files.add(f);
          c.imports.forEach(walk);
        };
        for (const d of entry.dynamicImports) {
          const c = bundle[d];
          if (c && c.type === 'chunk' && /[\\/]src[\\/]main\.ts$/.test(c.facadeModuleId ?? '')) walk(d);
        }
        const extra = [...files].filter((f) => f !== entry.fileName && !html.includes(f));
        return { html, tags: extra.map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, fetchpriority: 'high', href: `${base}${f}` }, injectTo: 'head' as const })) };
      },
    },
  };
}

// `vite build` makes the private office in dist/. `vite build --mode demo` makes the
// public sample-data demo in dist/demo/, served at /demo/.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: demo ? '/demo/' : '/',
    publicDir: demo ? false : 'public',
    plugins: demo ? [sampleIds(), botCount(), siteHead(), demoLinks(), preloadScene()] : [botCount(), siteHead(), preloadScene()],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      // Written only by `npm run deploy`. Local builds show "Not deployed yet".
      __DEPLOYED_AT__: JSON.stringify(process.env.DEPLOYED_AT ?? ''),
    },
    build: {
      chunkSizeWarningLimit: 900,
      // 2.2: every browser we target supports modulepreload, so the polyfill is dead weight (about 0.4 kB a page).
      modulePreload: { polyfill: false },
      sourcemap: false,
      outDir: demo ? 'dist/demo' : 'dist',
      emptyOutDir: true,
      // 1.8.0: the private build has a second page, /dashboard. The public demo does not.
      // 1.8.0: three.js is its own long-cached chunk, loaded after the small boot script.
      rolldownOptions: {
        // 3.2: the public sample ops tour ships only in the demo build (dist/demo/demo-ops.html,
        // served at /demo-ops). The private build never includes it.
        input: demo ? { main: 'index.html', demoOps: 'demo-ops.html' } : { main: 'index.html', dashboard: 'dashboard.html', invoicing: 'invoicing.html' },
        output: { advancedChunks: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } },
      },
    },
  };
});
