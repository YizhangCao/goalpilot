import "server-only";
import { z } from "zod";
import { db } from "@/server/db";

// The owner-facing half of coach comments (#30): a user reads the comments on
// their own goals. Coaches add and read theirs through coaching.ts only.

const ownerIdSchema = z.string().min(1);

/** A comment as the goal's owner sees it. The body is plain text. */
export type GoalComment = {
  id: string;
  goalId: string;
  body: string;
  createdAt: Date;
  authorName: string;
};

/** Comments on the user's own goals, oldest first. */
export async function listGoalComments(ownerId: string): Promise<GoalComment[]> {
  const owner = ownerIdSchema.parse(ownerId);
  const comments = await db.comment.findMany({
    where: { goal: { ownerId: owner } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      goalId: true,
      body: true,
      createdAt: true,
      author: { select: { name: true, email: true } },
    },
  });
  return comments.map(({ author, ...comment }) => ({
    ...comment,
    authorName: author.name ?? author.email ?? "A GoalPilot user",
  }));
}
