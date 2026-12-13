import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/server/db";

const E2E_USER = { id: "e2e-user", email: "e2e-user@example.test", name: "E2E User" };
const SESSION_MAX_AGE_SECONDS = 60 * 60;

/** Auth.js's session cookie name over plain HTTP (the E2E server). */
export const SESSION_COOKIE = "authjs.session-token";

/**
 * E2E only (callers check `isTestSignInEnabled` first): creates or reuses the
 * fixed E2E user and a fresh database session for it.
 */
export async function createTestSession(): Promise<{ token: string; maxAge: number }> {
  await db.user.upsert({ where: { id: E2E_USER.id }, update: {}, create: E2E_USER });
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      sessionToken: token,
      userId: E2E_USER.id,
      expires: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
    },
  });
  return { token, maxAge: SESSION_MAX_AGE_SECONDS };
}
