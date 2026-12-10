import "server-only";
import type { Env } from "@/server/env";

/**
 * The E2E-only sign-in path is on only when E2E_TEST_AUTH is exactly "1" and
 * NODE_ENV isn't production. `next build` / `next start` (and every Vercel
 * deploy) run with NODE_ENV=production, so it can't be turned on there, even
 * if the flag is set by mistake.
 */
export function isTestSignInEnabled(env: Pick<Env, "NODE_ENV" | "E2E_TEST_AUTH">): boolean {
  return env.NODE_ENV !== "production" && env.E2E_TEST_AUTH === "1";
}
