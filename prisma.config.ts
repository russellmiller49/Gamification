import "dotenv/config";

import { defineConfig } from "prisma/config";

// Prisma 7 CLI configuration. The CLI no longer auto-loads .env, hence the
// dotenv import above.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Used by the CLI (migrate/studio). The app itself connects through the
    // driver adapter in src/lib/prisma.ts.
    url: process.env.DATABASE_URL ?? "",
  },
});
