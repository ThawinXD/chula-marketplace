import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.test.ts'],
    // Integration test files start real Postgres 17, Garage and Meilisearch containers.
    hookTimeout: 180_000,
    testTimeout: 30_000,
  },
});
