import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  // Afterwards, hide the test pros these runs made from the local /ops New pros board.
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  // Mobile-first: the golden paths run on a 390×844 phone (test-plan-and-evals.md §1).
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } }],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // Always the local database and log-only sending, never real services.
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
      SEND_MODE: "log",
      // The scripted Mia: no API calls, no cost, same screens.
      MIA_PROVIDER: "scripted",
      // Vendor photos go to a local folder (gitignored .scratch/), never to cloud storage.
      MEDIA_STORE: "file",
      // Test-only signing secret; production sets its own in Vercel.
      AUTH_SECRET: "e2e-test-only-auth-secret-0123456789abcdef",
      // Who can open /ops in e2e.
      OPS_EMAILS: "ops@example.com,ops-booking@example.com,ops-review@example.com,ops-chats@example.com,ops-tests@example.com",
      // One private tester link for the test-run checks (decisions 2026-12-22).
      TESTER_CODES: "e2e:e2e-tester-code-0123456789",
      // Review alerts go to the test ops inbox only (decisions 2026-12-10).
      OPS_ALERT_EMAILS: "ops@example.com",
    },
  },
});
