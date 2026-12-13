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
 * A production build must come from a commit on `main`. Any other production
 * build (a promoted preview from another branch, or `vercel --prod` with no Git
 * ref) would ship code whose migrations never ran, so the build fails with this
 * message instead. Returns null when the build may go ahead.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
export function productionRefError(env) {
  if (env.VERCEL_ENV !== "production" || env.VERCEL_GIT_COMMIT_REF === "main") return null;
  const ref = env.VERCEL_GIT_COMMIT_REF || "unset";
  return (
    `Refusing a production build from ref ${ref}: production deploys only from commits on main, ` +
    "so that migrations run. Merge the change to main to deploy it."
  );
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
