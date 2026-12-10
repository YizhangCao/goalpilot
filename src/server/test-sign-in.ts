import "server-only";
import type { Env } from "@/server/env";

/**
 * The E2E-only sign-in path is on only when E2E_TEST_AUTH is exactly "1",
 * NODE_ENV isn't production, and VERCEL is not set at all. Two independent
 * guards: `next build` / `next start` run with NODE_ENV=production, and every
 * Vercel deployment sets VERCEL, so it stays off there even if NODE_ENV or the
 * flag is misconfigured.
 */
export function isTestSignInEnabled(
  env: Pick<Env, "NODE_ENV" | "E2E_TEST_AUTH" | "VERCEL">,
): boolean {
  return env.NODE_ENV !== "production" && env.VERCEL === undefined && env.E2E_TEST_AUTH === "1";
}
