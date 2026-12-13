import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { UnauthorizedError } from "@/server/errors";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { approveSuggestionAction, rejectSuggestionAction } from "./actions";

const ALICE = "owner-alice";
const BOB = "owner-bob";
const GENERIC_ERROR = "That suggestion can't be changed. Refresh and try again.";

const session = vi.hoisted(() => ({ owner: "owner-bob" as string | null }));
vi.mock("@/server/auth", async () => {
  const { UnauthorizedError } = await import("@/server/errors");
  return {
    getCurrentOwnerId: async () => {
      if (!session.owner) throw new UnauthorizedError();
      return session.owner;
    },
  };
});

/** A pending suggestion a month out, at 03:00 UTC (19:00 the evening before in the demo zone). */
async function pendingFor(ownerId: string) {
  const day = new Date(Date.now() + 30 * 86_400_000);
  day.setUTCHours(3, 0, 0, 0);
  const goal = await db.goal.create({
    data: { ownerId, title: "Thesis", targetDate: new Date(day.getTime() + 7 * 86_400_000) },
  });
  return db.suggestion.create({
    data: {
      ownerId,
      goalId: goal.id,
      start: day,
      end: new Date(day.getTime() + 60 * 60 * 1000),
      reason: "Free 1-hour window, deadline in 30 days, 100% left",
    },
  });
}

const statusOf = async (id: string) =>
  (await db.suggestion.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;

beforeEach(async () => {
  await seedUsers(ALICE, BOB);
  await db.calendarSetting.deleteMany();
  await db.auditEvent.deleteMany();
  await setCalendarSourceChoice(BOB, { source: "demo" });
  session.owner = BOB;
});

afterAll(async () => {
  await db.$disconnect();
});

describe("approve and reject server actions", () => {
  it("approve approves the session owner's pending suggestion", async () => {
    const item = await pendingFor(BOB);

    expect(await approveSuggestionAction(item.id)).toEqual({ status: "ok" });
    expect(await statusOf(item.id)).toBe("approved");
  });

  it("reject rejects the session owner's pending suggestion", async () => {
    const item = await pendingFor(BOB);

    expect(await rejectSuggestionAction(item.id)).toEqual({ status: "ok" });
    expect(await statusOf(item.id)).toBe("rejected");
  });

  it.each([
    ["approve", approveSuggestionAction],
    ["reject", rejectSuggestionAction],
  ])(
    "%s returns the generic error for another user's suggestion and leaves it pending",
    async (_, action) => {
      const alices = await pendingFor(ALICE);

      expect(await action(alices.id)).toEqual({ status: "error", message: GENERIC_ERROR });
      expect(await statusOf(alices.id)).toBe("pending");
    },
  );

  it.each([
    ["approve", approveSuggestionAction],
    ["reject", rejectSuggestionAction],
  ])("%s returns the generic error for an item that is no longer pending", async (_, action) => {
    const item = await pendingFor(BOB);
    await db.suggestion.update({ where: { id: item.id }, data: { status: "rejected" } });

    expect(await action(item.id)).toEqual({ status: "error", message: GENERIC_ERROR });
  });

  it.each([
    ["approve", approveSuggestionAction],
    ["reject", rejectSuggestionAction],
  ])("%s returns the generic error for input that isn't a suggestion ID", async (_, action) => {
    for (const input of ["", "not-an-id", 42, { id: "x" }, null]) {
      expect(await action(input as never)).toEqual({ status: "error", message: GENERIC_ERROR });
    }
  });

  it.each([
    ["approve", approveSuggestionAction],
    ["reject", rejectSuggestionAction],
  ])("%s still throws when nobody is signed in", async (_, action) => {
    const item = await pendingFor(BOB);
    session.owner = null;

    await expect(action(item.id)).rejects.toThrow(UnauthorizedError);
    expect(await statusOf(item.id)).toBe("pending");
  });
});
