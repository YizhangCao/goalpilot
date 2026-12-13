// Runs before `next build` on Vercel (the `vercel-build` script in
// package.json). On a production build it applies pending migrations with
// `prisma migrate deploy`; it never runs `migrate dev`. A production build that
// isn't from `main` fails. This script prints no URLs; Prisma's own output
// names the database host and name, never credentials.
import { spawnSync } from "node:child_process";
import { migrationDatabaseUrl, productionRefError, shouldMigrate } from "./should-migrate.mjs";

const refError = productionRefError(process.env);
if (refError) {
  console.error(refError);
  process.exit(1);
}

if (!shouldMigrate(process.env)) {
  console.log(
    `Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}, ` +
      `ref=${process.env.VERCEL_GIT_COMMIT_REF ?? "unset"}).`,
  );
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
