import { defineConfig } from "@playwright/test";

// Marketing screenshots for the landing page: `npm run screenshots`.
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.shots.ts",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
});
