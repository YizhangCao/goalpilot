import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../../test/seed-users";
import { acceptInvite, createInvite } from "./coach-links";
import { createGoal } from "./goals";
import { listCoachees, listCoacheeGoals } from "./coaching";

// Issue #29: an active coach sees the inviting user's goal titles, target
// dates and progress, read-only, and nobody else's.
const ALICE = "user-alice";
const BOB = "user-bob";
const COACH = "coach-carol";
const STRANGER = "coach-dave";

async function linkCoach(userId: string, coachId: string) {
  const { token } = await createInvite(userId);
  const result = await acceptInvite(coachId, token);
  if (!result.ok) throw new Error(`accept failed: ${result.reason}`);
}

beforeEach(async () => {
  await seedUsers(ALICE, BOB, COACH, STRANGER);
  await db.user.update({ where: { id: ALICE }, data: { name: "Alice A." } });
});

afterAll(async () => {
  await db.$disconnect();
});

describe("listCoacheeGoals", () => {
  it("shows an active coach the user's goals: title, target date, progress and status only", async () => {
    await createGoal(ALICE, {
      title: "Later",
      targetDate: "2027-01-10",
      description: "private notes",
    });
    await createGoal(ALICE, { title: "Sooner", targetDate: "2026-12-20", progress: 40 });
    await linkCoach(ALICE, COACH);

    const goals = await listCoacheeGoals(COACH, ALICE);

    expect(goals?.map((g) => g.title)).toEqual(["Sooner", "Later"]);
    expect(goals?.[0]).toMatchObject({ progress: 40, status: "not_started" });
    expect(goals?.[0]?.targetDate.toISOString()).toBe("2026-12-20T00:00:00.000Z");
    for (const goal of goals ?? []) {
      expect(Object.keys(goal).sort()).toEqual(
        ["id", "progress", "status", "targetDate", "title"].sort(),
      );
    }
  });

  it("shows nothing while the invite is not yet accepted", async () => {
    await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" });
    await createInvite(ALICE);

    expect(await listCoacheeGoals(COACH, ALICE)).toBeNull();
  });

  it("shows nothing of a user who didn't invite this coach", async () => {
    await createGoal(BOB, { title: "Bob's", targetDate: "2026-12-20" });
    await linkCoach(ALICE, COACH);

    expect(await listCoacheeGoals(COACH, BOB)).toBeNull();
    expect(await listCoacheeGoals(STRANGER, ALICE)).toBeNull();
  });

  it("shows nothing for an unknown or empty user ID", async () => {
    await linkCoach(ALICE, COACH);

    expect(await listCoacheeGoals(COACH, "no-such-user")).toBeNull();
    expect(await listCoacheeGoals(COACH, "")).toBeNull();
  });

  it("rejects an empty coach", async () => {
    await expect(listCoacheeGoals("", ALICE)).rejects.toThrow();
  });
});

describe("listCoachees", () => {
  it("lists only the users with an active link to this coach, with a display name", async () => {
    await linkCoach(ALICE, COACH);
    await createInvite(BOB);

    expect(await listCoachees(COACH)).toEqual([{ userId: ALICE, displayName: "Alice A." }]);
    expect(await listCoachees(STRANGER)).toEqual([]);
  });

  it("falls back to the email when the user has no name", async () => {
    await linkCoach(BOB, COACH);
    await db.user.update({ where: { id: BOB }, data: { name: null } });

    expect(await listCoachees(COACH)).toEqual([
      { userId: BOB, displayName: `${BOB}@example.test` },
    ]);
  });
});
