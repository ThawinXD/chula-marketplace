import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "."),
      "server-only": resolve(import.meta.dirname, "test/server-only-mock.ts"),
    },
  },
  test: {
    globals: false,
    // Root `pnpm test` runs several packages at once, some starting Docker containers; under that
    // load a jsdom test with several user-event clicks can pass the 5 s default though it takes
    // under a second alone.
    testTimeout: 15_000,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: [
            "app/**/*.test.ts",
            "lib/**/*.test.ts",
            "test/**/*.test.ts",
            "proxy.test.ts",
            "app/items/[id]/edit/page.test.tsx",
            "app/og/**/*.test.tsx",
            "lib/og-card.test.tsx",
          ],
          exclude: ["node_modules", ".next", "e2e", "lib/prepare-image.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          include: [
            "components/**/*.test.ts",
            "components/**/*.test.tsx",
            "app/**/*.test.tsx",
            "lib/**/*.test.tsx",
            "lib/prepare-image.test.ts",
          ],
          exclude: [
            "node_modules",
            ".next",
            "e2e",
            "app/items/[id]/edit/page.test.tsx",
            "app/og/**/*.test.tsx",
            "lib/og-card.test.tsx",
          ],
        },
      },
    ],
  },
});
