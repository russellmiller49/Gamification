import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Unit tests: pure functions only, no database, no Next.js runtime.
// env: some pure modules (e.g. runtime/access) import "@/lib/env", which
// fails fast on missing vars — give it inert values so unit tests stay
// runnable with zero setup. Nothing here ever connects to a database.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    env: {
      DATABASE_URL: "postgresql://unit-tests-do-not-connect/db",
      AUTH_SECRET: "unit-test-secret-not-for-production",
    },
  },
});
