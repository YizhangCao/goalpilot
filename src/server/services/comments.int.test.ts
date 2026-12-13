import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { db } from "@/server/db";
import { seedUsers } from "../../../test/seed-users";
import { acceptInvite, createInvite, revokeCoachLink } from "./coach-links";
import { addCoacheeComment, listCoacheeComments } from "./coaching";
import { listGoalComments } from "./comments";
import { createGoal } from "./goals";

// Issue #30: an active coach comments on the user's goals; the user sees the
// comments on each goal, oldest first; a coach without an active link can
// neither comment nor read comments. Enforced here, in the data layer.
const ALICE = "user-alice";
const BOB = "user-bob";
const COACH = "coach-carol";
const OTHER_COACH = "coach-erin";
const STRANGER = "coach-dave";

const T1 = new Date("2026-12-13T09:00:00.000Z");
const T2 = new Date("2026-12-13T10:00:00.000Z");
const T3 = new Date("2026-12-13T11:00:00.000Z");

async function linkCoach(userId: string, coachId: string) {
  const { link, token } = await createInvite(userId);
  const result = await acceptInvite(coachId, token);
  if (!result.ok) throw new Error(`accept failed: ${result.reason}`);
  return link.id;
}

let aliceGoal: string;

beforeEach(async () => {
  await seedUsers(ALICE, BOB, COACH, OTHER_COACH, STRANGER);
  await db.user.update({ where: { id: COACH }, data: { name: "Carol Coach" } });
  aliceGoal = (await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" })).id;
});

afterAll(async () => {
  await db.$disconnect();
});

describe("addCoacheeComment: an active coach comments on the user's goals", () => {
  it("stores the trimmed body with the coach as author, on that goal", async () => {
    await linkCoach(ALICE, COACH);

    const comment = await addCoacheeComment(COACH, aliceGoal, { body: "  Keep going  " }, T1);

    expect(comment).toMatchObject({ goalId: aliceGoal, body: "Keep going", createdAt: T1 });
    expect(Object.keys(comment ?? {}).sort()).toEqual(["body", "createdAt", "goalId", "id"]);
    const stored = await db.comment.findUniqueOrThrow({ where: { id: comment!.id } });
    expect(stored).toMatchObject({ goalId: aliceGoal, authorId: COACH, body: "Keep going" });
  });

  it.each([
    ["empty", ""],
    ["blank", "   "],
    ["over 1000 characters", "x".repeat(1001)],
  ])("rejects an %s body and stores nothing", async (_label, body) => {
    await linkCoach(ALICE, COACH);

    await expect(addCoacheeComment(COACH, aliceGoal, { body })).rejects.toBeInstanceOf(ZodError);
    expect(await db.comment.count()).toBe(0);
  });

  it("accepts a body of exactly 1000 characters", async () => {
    await linkCoach(ALICE, COACH);

    const comment = await addCoacheeComment(COACH, aliceGoal, { body: "x".repeat(1000) });

    expect(comment?.body).toHaveLength(1000);
  });
});

describe("a coach without an active link can't comment", () => {
  async function expectRefused(coachId: string, goalId: string) {
    expect(await addCoacheeComment(coachId, goalId, { body: "Hi" })).toBeNull();
    expect(await db.comment.count()).toBe(0);
  }

  it("refuses a coach the user never invited", async () => {
    await expectRefused(STRANGER, aliceGoal);
  });

  it("refuses a coach whose invite isn't accepted yet", async () => {
    await createInvite(ALICE);
    await expectRefused(COACH, aliceGoal);
  });

  it("refuses a revoked coach", async () => {
    const linkId = await linkCoach(ALICE, COACH);
    await revokeCoachLink(ALICE, linkId);

    await expectRefused(COACH, aliceGoal);
  });

  it("refuses a goal of a user who didn't invite this coach", async () => {
    await linkCoach(ALICE, COACH);
    const bobGoal = (await createGoal(BOB, { title: "Bob's", targetDate: "2026-12-20" })).id;

    await expectRefused(COACH, bobGoal);
  });

  it("refuses the owner commenting on their own goal through the coach path", async () => {
    await expectRefused(ALICE, aliceGoal);
  });

  it.each(["", "not-a-goal-id", "cjld2cjxh0000qzrmn831i7rn"])(
    "returns null for a missing or invalid goal id (%j)",
    async (goalId) => {
      await linkCoach(ALICE, COACH);
      await expectRefused(COACH, goalId);
    },
  );
});

describe("listCoacheeComments: a coach reads their own comments only", () => {
  it("lists this coach's comments on the user's goals, oldest first", async () => {
    await linkCoach(ALICE, COACH);
    await addCoacheeComment(COACH, aliceGoal, { body: "Second" }, T2);
    await addCoacheeComment(COACH, aliceGoal, { body: "First" }, T1);

    const comments = await listCoacheeComments(COACH, ALICE);

    expect(comments?.map((c) => c.body)).toEqual(["First", "Second"]);
  });

  it("doesn't show one coach another coach's comments", async () => {
    await linkCoach(ALICE, COACH);
    await linkCoach(ALICE, OTHER_COACH);
    await addCoacheeComment(OTHER_COACH, aliceGoal, { body: "From Erin" }, T1);
    await addCoacheeComment(COACH, aliceGoal, { body: "From Carol" }, T2);

    expect((await listCoacheeComments(COACH, ALICE))?.map((c) => c.body)).toEqual(["From Carol"]);
  });

  it("returns null without an active link, including after revocation", async () => {
    const linkId = await linkCoach(ALICE, COACH);
    await addCoacheeComment(COACH, aliceGoal, { body: "Before" }, T1);

    expect(await listCoacheeComments(STRANGER, ALICE)).toBeNull();
    await revokeCoachLink(ALICE, linkId);
    expect(await listCoacheeComments(COACH, ALICE)).toBeNull();
  });
});

describe("listGoalComments: the user sees comments on each goal", () => {
  it("lists comments on the user's goals oldest first, with the author's name, as plain text", async () => {
    await linkCoach(ALICE, COACH);
    const other = (await createGoal(ALICE, { title: "Other", targetDate: "2027-01-10" })).id;
    await addCoacheeComment(COACH, aliceGoal, { body: "<b>Third</b>" }, T3);
    await addCoacheeComment(COACH, other, { body: "First" }, T1);
    await addCoacheeComment(COACH, aliceGoal, { body: "Second" }, T2);

    const comments = await listGoalComments(ALICE);

    expect(comments.map((c) => [c.goalId, c.body])).toEqual([
      [other, "First"],
      [aliceGoal, "Second"],
      [aliceGoal, "<b>Third</b>"],
    ]);
    expect(comments[0]).toMatchObject({ authorName: "Carol Coach", createdAt: T1 });
  });

  it("keeps a revoked coach's comments visible to the user", async () => {
    const linkId = await linkCoach(ALICE, COACH);
    await addCoacheeComment(COACH, aliceGoal, { body: "Before revoke" }, T1);
    await revokeCoachLink(ALICE, linkId);

    expect((await listGoalComments(ALICE)).map((c) => c.body)).toEqual(["Before revoke"]);
  });

  it("shows a user only comments on their own goals", async () => {
    await linkCoach(BOB, COACH);
    const bobGoal = (await createGoal(BOB, { title: "Bob's", targetDate: "2026-12-20" })).id;
    await addCoacheeComment(COACH, bobGoal, { body: "For Bob" }, T1);

    expect(await listGoalComments(ALICE)).toEqual([]);
    expect(await listGoalComments(COACH)).toEqual([]);
  });

  it("deletes a goal's comments with the goal", async () => {
    await linkCoach(ALICE, COACH);
    await addCoacheeComment(COACH, aliceGoal, { body: "Gone soon" }, T1);
    await db.goal.delete({ where: { id: aliceGoal } });

    expect(await db.comment.count()).toBe(0);
  });
});
