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

/** The shape `createInvite` produces: 32 bytes, base64url, no padding. */
const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export type AcceptResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "invalid" | "expired" | "used" | "own_invite" | "already_coaching" };

/**
 * The signed-in coach accepts an invite. Only an `invited`, unexpired link
 * can become `active`, and the change is one conditional update, so a token
 * works once even when two coaches use it at the same moment. Unknown,
 * malformed and revoked tokens all read as `invalid`. A user can't coach
 * themselves, and a pair has at most one active link.
 */
export async function acceptInvite(
  coachId: string,
  token: string,
  now: Date = new Date(),
): Promise<AcceptResult> {
  const coach = userIdSchema.parse(coachId);
  const parsed = inviteTokenSchema.safeParse(token);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const link = await db.coachLink.findUnique({
    where: { tokenHash: hashInviteToken(parsed.data) },
    select: { id: true, userId: true, status: true, expiresAt: true },
  });
  if (!link || link.status === "revoked") return { ok: false, reason: "invalid" };
  if (link.status === "active") return { ok: false, reason: "used" };
  if (link.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  if (link.userId === coach) return { ok: false, reason: "own_invite" };

  return db.$transaction(async (tx): Promise<AcceptResult> => {
    // Serializes accepts for this user and coach, so two different invites
    // accepted at once can't leave two active links for the same pair.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${link.userId}), hashtext(${coach}))`;

    const existing = await tx.coachLink.count({
      where: { userId: link.userId, coachId: coach, status: "active" },
    });
    if (existing > 0) return { ok: false, reason: "already_coaching" };

    const { count } = await tx.coachLink.updateMany({
      where: { id: link.id, status: "invited", expiresAt: { gt: now } },
      data: { status: "active", coachId: coach, acceptedAt: now },
    });
    // Lost a race: another accept (or a revoke) got there first.
    if (count === 0) return { ok: false, reason: "used" };
    return { ok: true, userId: link.userId };
  });
}

/**
 * Revokes one of the user's own invited or active links. Returns false for a
 * link that is already revoked, belongs to someone else or doesn't exist (all
 * look the same). A revoked invite's token stops working; a revoked coach
 * loses access at once, since every coach read checks for an active link.
 */
export async function revokeCoachLink(
  userId: string,
  linkId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const user = userIdSchema.parse(userId);
  const id = z.string().min(1).safeParse(linkId);
  if (!id.success) return false;

  const { count } = await db.coachLink.updateMany({
    where: { id: id.data, userId: user, status: { in: ["invited", "active"] } },
    data: { status: "revoked", revokedAt: now },
  });
  return count > 0;
}

/** A link in the user's list, with who coaches through it (null until accepted). */
export type CoachLinkListItem = CoachLinkView & { coachName: string | null };

/** The user's own coach links, newest first. */
export async function listCoachLinks(userId: string): Promise<CoachLinkListItem[]> {
  const user = userIdSchema.parse(userId);
  const links = await db.coachLink.findMany({
    where: { userId: user },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { ...linkView, coach: { select: { name: true, email: true } } },
  });
  return links.map(({ coach, ...link }) => ({
    ...link,
    coachName: coach ? (coach.name ?? coach.email ?? "A GoalPilot user") : null,
  }));
}
