// Runs before `next build` on Vercel (the `vercel-build` script in
// package.json). On a production build it applies pending migrations with
// `prisma migrate deploy`; it never runs `migrate dev`. Prints no URLs.
import { spawnSync } from "node:child_process";
import { migrationDatabaseUrl, shouldMigrate } from "./should-migrate.mjs";

if (!shouldMigrate(process.env)) {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}).`);
  process.exit(0);
}

const databaseUrl = migrationDatabaseUrl(process.env);
if (!databaseUrl) {
  console.error("Production build: DATABASE_URL is not set, so migrations can't run.");
  process.exit(1);
}

console.log("Production build: running prisma migrate deploy.");
const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, DATABASE_URL: databaseUrl },
});
process.exit(result.status ?? 1);
