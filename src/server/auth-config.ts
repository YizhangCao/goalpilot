import "server-only";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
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
    // The default callback drops the user's ID; keep it (and nothing else extra).
    session({ session, user }) {
      return {
        expires: session.expires,
        user: { id: user.id, name: user.name, email: user.email, image: user.image },
      } as typeof session;
    },
  },
} satisfies NextAuthConfig;
