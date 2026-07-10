import { execSync } from "node:child_process";

import { config } from "dotenv";

/**
 * Runs once before the integration suite: applies migrations to the
 * dedicated test database (created by docker/postgres-init.sql).
 */
export default function globalSetup(): void {
  config();
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error(
      "DATABASE_URL_TEST is required — is docker compose up and .env present?",
    );
  }
  execSync("pnpm prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: "inherit",
  });
}
