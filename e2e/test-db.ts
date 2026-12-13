import { execSync } from "node:child_process";
import { getTestDatabaseUrl } from "../test/test-database-url";

/**
 * Runs a fixed SQL script on the test database through the Prisma CLI, the same
 * way test/int-global-setup.ts applies migrations. (Specs can't import the
 * generated Prisma client: it uses import.meta, and Playwright loads specs as
 * CommonJS.) Never interpolate untrusted values into the script.
 */
export function executeOnTestDb(sql: string): void {
  execSync("npx prisma db execute --stdin", {
    input: sql,
    stdio: ["pipe", "ignore", "inherit"],
    env: { ...process.env, DATABASE_URL: getTestDatabaseUrl() },
  });
}
