import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { CoachLink } from "@/generated/prisma/client";
import { db } from "@/server/db";

// The user-facing half of coach access (#29). Every function takes the
// signed-in user explicitly and scopes its query by that user.

/** How long an unaccepted invite link stays usable. */
export const INVITE_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const userIdSchema = z.string().min(1);

/** A coach link as the inviting user sees it: never the token hash. */
export type CoachLinkView = Omit<CoachLink, "tokenHash">;

const linkView = {
  id: true,
  userId: true,
  coachId: true,
  status: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** SHA-256 of an invite token, the only form in which it is stored. */
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Creates an invite for the user and returns its token once. The token is
 * 32 random bytes (base64url); only its hash is stored, so a database leak
 * can't be turned into working invite links. No email is sent: the user
 * shares the link themselves.
 */
export async function createInvite(
  userId: string,
  now: Date = new Date(),
): Promise<{ link: CoachLinkView; token: string }> {
  const user = userIdSchema.parse(userId);
  const token = randomBytes(32).toString("base64url");
  const link = await db.coachLink.create({
    data: {
      userId: user,
      tokenHash: hashInviteToken(token),
      expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * DAY_MS),
      createdAt: now,
    },
    select: linkView,
  });
  return { link, token };
}

/** The user's own coach links, newest first. */
export async function listCoachLinks(userId: string): Promise<CoachLinkView[]> {
  const user = userIdSchema.parse(userId);
  return db.coachLink.findMany({
    where: { userId: user },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: linkView,
  });
}
