import "server-only";
import NextAuth from "next-auth";
import { authConfig } from "@/server/auth-config";
import { getEnv } from "@/server/env";
import { UnauthorizedError } from "@/server/errors";

// Lazy init: env.ts validates the Auth.js secrets on each use, and the build
// never needs them to import this module.
export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  getEnv();
  return authConfig;
});

/**
 * The owner of the current request: the signed-in user's ID, from the
 * server-side session. Callers never take an owner ID from the request.
 * Throws `UnauthorizedError` when nobody is signed in.
 */
export async function getCurrentOwnerId(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new UnauthorizedError();
  return id;
}
