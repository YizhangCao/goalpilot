// Pure decisions for the Vercel build (scripts/vercel-build.mjs). Kept free of
// I/O so the unit tests can cover them.

/**
 * Only a Vercel production build migrates. Preview and development builds,
 * and anything without VERCEL_ENV (local and CI builds), never touch the
 * production database.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {boolean}
 */
export function shouldMigrate(env) {
  return env.VERCEL_ENV === "production";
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
