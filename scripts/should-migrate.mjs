// Pure decisions for the Vercel build (scripts/vercel-build.mjs). Kept free of
// I/O so the unit tests can cover them.

/**
 * Only a Vercel production build of a commit on `main` migrates. Preview and
 * development builds, local and CI builds (no VERCEL_ENV), promoted previews
 * from other branches and `vercel --prod` deploys (no Git ref) never touch the
 * production database.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {boolean}
 */
export function shouldMigrate(env) {
  return env.VERCEL_ENV === "production" && env.VERCEL_GIT_COMMIT_REF === "main";
}

/**
 * The URL `prisma migrate deploy` should use. Migrate takes advisory locks,
 * which a pooled (PgBouncer) connection can't hold, so prefer the direct URL
 * the Vercel Neon integration provides.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string | undefined}
 */
export function migrationDatabaseUrl(env) {
  return env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || undefined;
}
