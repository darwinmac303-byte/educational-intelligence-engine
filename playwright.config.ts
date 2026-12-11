import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against `next start` and the LOCAL Supabase stack (with
 * Mailpit for confirmation emails). See docs/TESTING.md.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // The JEE short notes are a controlled preview: on for E2E only.
    env: { EIE_STUDY_NOTES_PREVIEW: "1" },
  },
});
