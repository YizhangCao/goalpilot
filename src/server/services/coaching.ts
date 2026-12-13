import "server-only";
import { z } from "zod";
import type { GoalStatus } from "@/generated/prisma/client";
import { commentCreateSchema } from "@/lib/schemas/comment";
import { goalIdSchema } from "@/lib/schemas/goal";
import { db } from "@/server/db";

// The coach-facing half of coach access (#29, #30, docs/architecture.md
// Decision 4). This module is the only code path a coach has to another user's
// data. It reads goals through an explicit field allow list (no descriptions,
// no calendar, suggestions, briefs or audit data), and its one write adds the
// coach's own comment to a goal. Every function needs an active coach link.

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

/** A comment as the coach who wrote it sees it (#30). */
export type CoachComment = { id: string; goalId: string; body: string; createdAt: Date };

const coachCommentFields = { id: true, goalId: true, body: true, createdAt: true } as const;

/**
 * Adds this coach's comment to a goal whose owner has an active link to them
 * (#30). The body is checked first, so a bad body throws a ZodError whoever
 * sends it. A missing goal, another user's goal and a goal without an active
 * link all give null, so the coach can't tell them apart.
 */
export async function addCoacheeComment(
  coachId: string,
  goalId: string,
  input: unknown,
  now: Date = new Date(),
): Promise<CoachComment | null> {
  const coach = idSchema.parse(coachId);
  const { body } = commentCreateSchema.parse(input);
  const id = goalIdSchema.safeParse(goalId);
  if (!id.success) return null;

  // The goal and the link in one query: the goal's owner must have an active
  // link to this coach. The owner can't pass it, since nobody coaches themselves.
  const goal = await db.goal.findFirst({
    where: { id: id.data, owner: { coachLinks: { some: { coachId: coach, status: "active" } } } },
    select: { id: true },
  });
  if (!goal) return null;

  return db.comment.create({
    data: { goalId: goal.id, authorId: coach, body, createdAt: now },
    select: coachCommentFields,
  });
}

/**
 * This coach's own comments on the user's goals, oldest first, if the link is
 * active; otherwise null. A coach never sees another coach's comments.
 */
export async function listCoacheeComments(
  coachId: string,
  userId: string,
): Promise<CoachComment[] | null> {
  const coach = idSchema.parse(coachId);
  const user = idSchema.safeParse(userId);
  if (!user.success) return null;

  const link = await db.coachLink.findFirst({
    where: { userId: user.data, coachId: coach, status: "active" },
    select: { id: true },
  });
  if (!link) return null;

  return db.comment.findMany({
    where: { authorId: coach, goal: { ownerId: user.data } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: coachCommentFields,
  });
}
