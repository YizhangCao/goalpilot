import "server-only";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { safeReturnPath } from "@/lib/auth/safe-return-path";
import { db } from "@/server/db";

/**
 * Auth.js configuration (#32): Google sign-in only, with database sessions in
 * the Prisma adapter tables. Scopes are exactly `openid email profile`; the
 * Calendar scope comes later (#33).
 *
 * The client ID, client secret and AUTH_SECRET are read by Auth.js from
 * AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and AUTH_SECRET, which `getEnv()`
 * validates before every use (see `auth.ts`).
 */
export const authConfig = {
  adapter: PrismaAdapter(db as unknown as Parameters<typeof PrismaAdapter>[0]),
  providers: [Google({ authorization: { params: { scope: "openid email profile" } } })],
  session: { strategy: "database" },
  pages: { signIn: "/sign-in" },
  callbacks: {
    // Return only to a same-origin relative path; anything else goes to "/".
    // Auth.js hands the stored callbackUrl back as an absolute URL on our own
    // origin, so that is reduced to its path first (the trailing "/" in the
    // prefix keeps look-alike hosts such as localhost:3000.evil.example out).
    redirect({ url, baseUrl }) {
      const path = url.startsWith(`${baseUrl}/`) ? url.slice(baseUrl.length) : url;
      return `${baseUrl}${safeReturnPath(path)}`;
    },
    // The default callback drops the user's ID; keep it (and nothing else extra).
    session({ session, user }) {
      return {
        expires: session.expires,
        user: { id: user.id, name: user.name, email: user.email, image: user.image },
      } as typeof session;
    },
  },
} satisfies NextAuthConfig;
