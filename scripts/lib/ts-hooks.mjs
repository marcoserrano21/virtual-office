// Test helper (1.8.0): lets plain `node` import the app's TypeScript modules that use
// extension-less relative imports ('./bot' for './bot.ts'). Use with
//   node --experimental-transform-types --import ./scripts/lib/ts-hooks.mjs script.mjs
// Never shipped: Vite resolves these on its own for the real build.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
