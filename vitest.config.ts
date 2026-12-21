import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// `~/` is `src/`, as in tsconfig.json (Astro reads it there; Vitest needs it here).
export default defineConfig({
  resolve: { alias: [{ find: /^~\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) }] },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
