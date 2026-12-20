import { defineConfig } from "@playwright/test";

// E2E tests load the built Chrome extension (.output/chrome-mv3) in Chromium.
// Run `npm run test:e2e`, which builds first.
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.e2e.ts",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  // Extensions need a persistent context; keep runs serial for stability
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
});
