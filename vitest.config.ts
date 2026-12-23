import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// `~/` is `src/`, as in tsconfig.json (Astro reads it there; Vitest needs it here).
export default defineConfig({
  resolve: {
    alias: [
      { find: /^~\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) },
      // Service tests run in Node against a local D1 (D69): the Workers runtime module is a small stand-in.
      { find: /^cloudflare:workers$/, replacement: fileURLToPath(new URL('./src/test/cloudflare-workers.ts', import.meta.url)) },
    ],
  },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Database tests take a second or two alone, but passed the usual 5 seconds with other checks running beside them.
    testTimeout: 20_000,
  },
});
