import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Each test file starts its own Meilisearch container; the first run also pulls the image.
    hookTimeout: 180_000,
    testTimeout: 30_000,
  },
});
