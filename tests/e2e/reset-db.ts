/**
 * E2E database reset, run via `tsx` from Playwright's global setup (the
 * generated Prisma client is ESM-only and cannot be required from
 * Playwright's CJS loader). Expects DATABASE_URL, E2E_CREATOR_EMAIL and
 * E2E_CREATOR_PASSWORD in the environment.
 */
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/modules/auth/password";

const databaseUrl = process.env.DATABASE_URL;
const email = process.env.E2E_CREATOR_EMAIL;
const password = process.env.E2E_CREATOR_PASSWORD;
if (!databaseUrl || !email || !password) {
  throw new Error("reset-db: missing DATABASE_URL / E2E_CREATOR_* env");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

async function main(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename != '_prisma_migrations'
  `;
  if (tables.length > 0) {
    const joined = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${joined} CASCADE`);
  }

  await prisma.creator.create({
    data: {
      email: email as string,
      name: "E2E Creator",
      passwordHash: await hashPassword(password as string),
    },
  });
  console.log("e2e database reset complete");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
