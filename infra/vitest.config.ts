import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Building the backup image and starting three containers takes a while on the first run.
    hookTimeout: 300_000,
    testTimeout: 120_000,
  },
});
