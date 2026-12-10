import { getEnv } from "@/server/env";
import { createTestSession, SESSION_COOKIE } from "@/server/services/test-session";
import { isTestSignInEnabled } from "@/server/test-sign-in";

/**
 * E2E only: signs in a fixed test user without Google. Returns 404 (and
 * touches nothing) unless E2E_TEST_AUTH=1, NODE_ENV isn't production and
 * VERCEL is unset.
 */
export const POST: (request: Request) => Promise<Response> = async () => {
  if (!isTestSignInEnabled(getEnv())) {
    return new Response(null, { status: 404 });
  }

  const { token, maxAge } = await createTestSession();
  return new Response(null, {
    status: 204,
    headers: {
      "set-cookie": `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`,
    },
  });
};
