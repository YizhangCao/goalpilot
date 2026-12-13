import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { listQueue } from "./approval";

const ALICE = "owner-alice";
const BOB = "owner-bob";

const at = (local: string) => new Date(`${local}-08:00`);

async function goal(ownerId: string, title: string) {
  return db.goal.create({
    data: { ownerId, title, targetDate: new Date("2026-12-31T00:00:00Z") },
  });
}

async function suggestion(
  ownerId: string,
  goalId: string,
  start: string,
  end: string,
  reason = "Free 1-hour window, deadline in 17 days, 100% left",
) {
  return db.suggestion.create({
    data: { ownerId, goalId, start: at(start), end: at(end), reason },
  });
}

beforeEach(async () => {
  await seedUsers(ALICE, BOB);
  await db.calendarSetting.deleteMany();
  await db.auditEvent.deleteMany();
  await setCalendarSourceChoice(ALICE, { source: "demo" });
});

afterAll(async () => {
  await db.$disconnect();
});

describe("listQueue: the owner's pending suggestions", () => {
  it("lists the owner's pending suggestions with goal title, time and reason, soonest first", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const apps = await goal(ALICE, "Job applications");
    const later = await suggestion(ALICE, thesis.id, "2026-12-16T13:00:00", "2026-12-16T14:00:00");
    const sooner = await suggestion(
      ALICE,
      apps.id,
      "2026-12-15T09:00:00",
      "2026-12-15T10:00:00",
      "Free 3-hour window, deadline in 16 days, 100% left",
    );
    const bobGoal = await goal(BOB, "Bob's goal");
    await suggestion(BOB, bobGoal.id, "2026-12-14T09:00:00", "2026-12-14T10:00:00");

    const { pending } = await listQueue(ALICE);

    expect(pending).toEqual([
      {
        id: sooner.id,
        goalTitle: "Job applications",
        start: sooner.start,
        end: sooner.end,
        reason: "Free 3-hour window, deadline in 16 days, 100% left",
        status: "pending",
        decidedAt: null,
      },
      {
        id: later.id,
        goalTitle: "Thesis draft",
        start: later.start,
        end: later.end,
        reason: later.reason,
        status: "pending",
        decidedAt: null,
      },
    ]);
  });

  it("leaves decided suggestions out of the pending list", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const kept = await suggestion(ALICE, thesis.id, "2026-12-15T09:00:00", "2026-12-15T10:00:00");
    const decided = await suggestion(
      ALICE,
      thesis.id,
      "2026-12-16T09:00:00",
      "2026-12-16T10:00:00",
    );
    await db.suggestion.update({ where: { id: decided.id }, data: { status: "rejected" } });

    const { pending } = await listQueue(ALICE);

    expect(pending.map((item) => item.id)).toEqual([kept.id]);
  });
});
