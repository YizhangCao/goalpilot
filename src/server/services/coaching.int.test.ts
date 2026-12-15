import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../../test/seed-users";
import { acceptInvite, createInvite, revokeCoachLink } from "./coach-links";
import { createGoal } from "./goals";
import { listCoachees, listCoacheeGoals } from "./coaching";

// Issue #29: an active coach sees the inviting user's goal titles, target
// dates and progress, read-only, and nobody else's.
const ALICE = "user-alice";
const BOB = "user-bob";
const COACH = "coach-carol";
const STRANGER = "coach-dave";

async function linkCoach(userId: string, coachId: string) {
  const { link, token } = await createInvite(userId);
  const result = await acceptInvite(coachId, token);
  if (!result.ok) throw new Error(`accept failed: ${result.reason}`);
  return link.id;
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

describe("revokeCoachLink", () => {
  it("ends an active link: afterwards the coach sees nothing", async () => {
    await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" });
    const linkId = await linkCoach(ALICE, COACH);

    expect(await revokeCoachLink(ALICE, linkId)).toBe(true);

    expect(await listCoacheeGoals(COACH, ALICE)).toBeNull();
    expect(await listCoachees(COACH)).toEqual([]);
    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: linkId } });
    expect(stored.status).toBe("revoked");
    expect(stored.revokedAt).toBeInstanceOf(Date);
  });

  it("cancels a pending invite, so its link no longer works", async () => {
    const { link, token } = await createInvite(ALICE);

    expect(await revokeCoachLink(ALICE, link.id)).toBe(true);
    expect(await acceptInvite(COACH, token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("can't revoke another user's link", async () => {
    const linkId = await linkCoach(ALICE, COACH);

    expect(await revokeCoachLink(BOB, linkId)).toBe(false);
    expect(await revokeCoachLink(COACH, linkId)).toBe(false);
    expect(await listCoacheeGoals(COACH, ALICE)).toEqual([]);
  });

  it("returns false for a link that is already revoked or doesn't exist", async () => {
    const linkId = await linkCoach(ALICE, COACH);
    await revokeCoachLink(ALICE, linkId);

    expect(await revokeCoachLink(ALICE, linkId)).toBe(false);
    expect(await revokeCoachLink(ALICE, "no-such-link")).toBe(false);
    expect(await revokeCoachLink(ALICE, "")).toBe(false);
  });

  it("lets the user invite the same coach again after revoking", async () => {
    const linkId = await linkCoach(ALICE, COACH);
    await revokeCoachLink(ALICE, linkId);

    await linkCoach(ALICE, COACH);
    expect(await listCoacheeGoals(COACH, ALICE)).toEqual([]);
  });
});
