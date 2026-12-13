import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { planMyWeek } from "./actions";

const ALICE = "owner-alice";
const BOB = "owner-bob";

const session = vi.hoisted(() => ({ owner: "owner-bob" }));
vi.mock("@/server/auth", () => ({ getCurrentOwnerId: async () => session.owner }));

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

  it("returns each goal with no free time as its title and target date", async () => {
    await setCalendarSourceChoice(BOB, { source: "demo" });
    // Due in 10 minutes: no 30-minute block can fit before it.
    const targetDate = new Date(Date.now() + 10 * 60 * 1000);
    await db.goal.create({ data: { ownerId: BOB, title: "Cover letter", targetDate } });

    expect(await planMyWeek()).toEqual({
      status: "planned",
      saved: 0,
      noFreeTime: [{ title: "Cover letter", targetDate: targetDate.toISOString().slice(0, 10) }],
    });
  });
});
