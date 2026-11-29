import { defineConfig } from "vitest/config";

/* Runs the app's own assistant code in Node with the real sentence model from this computer's cache (no download):
   npx vitest run --config vitest.harness.config.js   (see scripts/harness/app-ask.run.js). Not part of npm test. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["scripts/harness/**/*.run.js"],
    testTimeout: 3600000,
    hookTimeout: 600000,
  },
});
