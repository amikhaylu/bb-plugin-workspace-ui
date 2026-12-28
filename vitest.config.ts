import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    // On a busy computer a page of the plugin takes seconds to draw.
    testTimeout: 30_000,
    globalSetup: ["@get-bb/plugin-sdk/testing/vitest-global-setup"],
  },
});
