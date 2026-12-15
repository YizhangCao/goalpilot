import "server-only";
import { z } from "zod";
import type { GoalStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";

// The coach-facing half of coach access (#29, docs/architecture.md Decision 4).
// This module is the only code path a coach has to another user's data, and it
// reads goals only, through an explicit field allow list: no descriptions, no
// calendar, suggestions, briefs or audit data, and no writes.

const idSchema = z.string().min(1);

/** A goal as a coach sees it. */
export type CoacheeGoal = {
  id: string;
  title: string;
  targetDate: Date;
  progress: number;
  status: GoalStatus;
};

export type Coachee = { userId: string; displayName: string };

const coacheeGoalFields = {
  id: true,
  title: true,
  targetDate: true,
  progress: true,
  status: true,
} as const;

/** The users who invited this coach and whose link is active. */
export async function listCoachees(coachId: string): Promise<Coachee[]> {
  const coach = idSchema.parse(coachId);
  const links = await db.coachLink.findMany({
    where: { coachId: coach, status: "active" },
    orderBy: [{ acceptedAt: "asc" }, { id: "asc" }],
    select: { user: { select: { id: true, name: true, email: true } } },
  });
  return links.map(({ user }) => ({
    userId: user.id,
    displayName: user.name ?? user.email ?? "A GoalPilot user",
  }));
}

/**
 * The user's goals, read-only, if this coach has an active link to them;
 * otherwise null, so a user who never invited the coach looks the same as a
 * user who doesn't exist.
 */
export async function listCoacheeGoals(
  coachId: string,
  userId: string,
): Promise<CoacheeGoal[] | null> {
  const coach = idSchema.parse(coachId);
  const user = idSchema.safeParse(userId);
  if (!user.success) return null;

  const link = await db.coachLink.findFirst({
    where: { userId: user.data, coachId: coach, status: "active" },
    select: { id: true },
  });
  if (!link) return null;

  return db.goal.findMany({
    where: { ownerId: user.data },
    orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
    select: coacheeGoalFields,
  });
}
