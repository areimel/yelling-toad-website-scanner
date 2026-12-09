import { defineConfig } from "@playwright/test";

// One worker: every test opens the real app in the nested X display (see e2e/app.ts), one window at a time.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "test-results",
});
