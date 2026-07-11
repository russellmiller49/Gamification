import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

loadEnv();

const E2E_PORT = 3210;
const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
const E2E_DATABASE_URL =
  process.env.DATABASE_URL_TEST ??
  "postgresql://questforge:questforge@localhost:5432/questforge_test";

export const E2E_CREATOR_EMAIL = "creator@questforge.dev";
export const E2E_CREATOR_PASSWORD = "e2e-test-password";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 60_000,
  retries: process.env.CI ? 2 : 0,
  // Serial: specs share one database and one creator account — parallel
  // workers interleave server actions whose revalidations reset the other
  // spec's in-flight dialog forms.
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Production build against the test database: dev-server first-compile
    // latency causes flaky timeouts.
    command: `pnpm build && pnpm exec next start --port ${E2E_PORT}`,
    url: `${E2E_BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      APP_URL: E2E_BASE_URL,
      AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-secret-not-for-production",
      AUTH_TRUST_HOST: "true",
    },
  },
});
