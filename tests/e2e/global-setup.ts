import { execSync } from "node:child_process";

import { config as loadEnv } from "dotenv";

import { E2E_CREATOR_EMAIL, E2E_CREATOR_PASSWORD } from "../../playwright.config";

/**
 * Prepares the shared test database: migrations, clean slate, and the
 * creator account the spec signs in with. Database work happens in a tsx
 * subprocess because the generated Prisma client is ESM-only.
 */
export default function globalSetup(): void {
  loadEnv();
  const databaseUrl =
    process.env.DATABASE_URL_TEST ??
    "postgresql://questforge:questforge@localhost:5432/questforge_test";

  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    E2E_CREATOR_EMAIL,
    E2E_CREATOR_PASSWORD,
  };

  execSync("pnpm prisma migrate deploy", { env, stdio: "inherit" });
  execSync("pnpm exec tsx tests/e2e/reset-db.ts", { env, stdio: "inherit" });
}
