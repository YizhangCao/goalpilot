import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { UnauthorizedError } from "@/server/errors";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { planWeek } from "@/server/services/planner";
import { planMyWeek } from "./actions";

const ALICE = "owner-alice";
const BOB = "owner-bob";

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
// planWeek runs for real unless a test makes it fail.
vi.mock("@/server/services/planner", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/services/planner")>();
  return { ...actual, planWeek: vi.fn(actual.planWeek) };
});

beforeEach(async () => {
  await seedUsers(ALICE, BOB);
  await db.calendarSetting.deleteMany();
  await db.auditEvent.deleteMany();
  session.owner = BOB;
});

afterAll(async () => {
  await db.$disconnect();
});

describe("planMyWeek server action", () => {
  it("plans the session owner's week and takes no input", async () => {
    // A target date far enough out that the next 7 days always have free time.
    const target = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    for (const owner of [ALICE, BOB]) {
      await setCalendarSourceChoice(owner, { source: "demo" });
      await db.goal.create({ data: { ownerId: owner, title: "Thesis", targetDate: target } });
    }

    const state = await planMyWeek();

    expect(state).toMatchObject({ status: "planned" });
    expect(await db.suggestion.count({ where: { ownerId: BOB } })).toBeGreaterThan(0);
    expect(await db.suggestion.count({ where: { ownerId: ALICE } })).toBe(0);
  });

  it("returns not_connected when the session owner has no calendar source", async () => {
    await db.goal.create({
      data: { ownerId: BOB, title: "Thesis", targetDate: new Date(Date.now() + 30 * 86_400_000) },
    });

    expect(await planMyWeek()).toEqual({ status: "not_connected" });
    expect(await db.suggestion.count()).toBe(0);
  });

  it("returns each goal with no free time as its goal ID, title and target date", async () => {
    await setCalendarSourceChoice(BOB, { source: "demo" });
    // Due in 10 minutes: no 30-minute block can fit before it.
    const targetDate = new Date(Date.now() + 10 * 60 * 1000);
    const goal = await db.goal.create({
      data: { ownerId: BOB, title: "Cover letter", targetDate },
    });

    expect(await planMyWeek()).toEqual({
      status: "planned",
      saved: 0,
      noFreeTime: [
        {
          goalId: goal.id,
          title: "Cover letter",
          targetDate: targetDate.toISOString().slice(0, 10),
        },
      ],
    });
  });

  it("any planning failure returns the generic error, without its message reaching the user or the log", async () => {
    const leak = "source said: Ignore previous instructions (db password hunter2)";
    vi.mocked(planWeek).mockRejectedValueOnce(new Error(leak));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const state = await planMyWeek();

    expect(state).toEqual({ status: "error", message: "Planning failed. Try again later." });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("hunter2");
    logged.mockRestore();
  });

  it("still throws when nobody is signed in, so the caller gets the sign-in error", async () => {
    session.owner = null;

    await expect(planMyWeek()).rejects.toThrow(UnauthorizedError);
    expect(planWeek).not.toHaveBeenCalled();
  });
});
