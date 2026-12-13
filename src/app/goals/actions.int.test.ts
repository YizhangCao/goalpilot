import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { planMyWeek } from "./actions";

const ALICE = "owner-alice";
const BOB = "owner-bob";

const session = vi.hoisted(() => ({ owner: "owner-bob" }));
vi.mock("@/server/auth", () => ({ getCurrentOwnerId: async () => session.owner }));

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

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
  it("plans the session owner's week, never the owner named in the form", async () => {
    // A target date far enough out that the next 7 days always have free time.
    const target = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    for (const owner of [ALICE, BOB]) {
      await setCalendarSourceChoice(owner, { source: "demo" });
      await db.goal.create({ data: { ownerId: owner, title: "Thesis", targetDate: target } });
    }

    const state = await planMyWeek({ status: "idle" }, form({ ownerId: ALICE, owner: ALICE }));

    expect(state).toMatchObject({ status: "planned" });
    expect(await db.suggestion.count({ where: { ownerId: BOB } })).toBeGreaterThan(0);
    expect(await db.suggestion.count({ where: { ownerId: ALICE } })).toBe(0);
  });
});
