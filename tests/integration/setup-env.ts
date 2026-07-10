import { config } from "dotenv";

// Runs in the worker before each test file's imports: point every app module
// (src/lib/env.ts parses at import time) at the test database.
config();

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) {
  throw new Error("DATABASE_URL_TEST is required for integration tests");
}
process.env.DATABASE_URL = testUrl;
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "integration-test-secret";
process.env.APP_URL = process.env.APP_URL ?? "http://localhost:3000";
