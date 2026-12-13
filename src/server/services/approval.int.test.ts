import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { ApprovalError, approveSuggestion, listQueue, rejectSuggestion } from "./approval";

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

// Sunday 08:00 in the demo time zone. The demo week counts from the day of
// `now`, so Monday (day 1) has a meeting 14:00–15:00.
const NOW = at("2026-12-13T08:00:00");

async function stored(id: string) {
  return db.suggestion.findUniqueOrThrow({
    where: { id },
    select: { status: true, transitions: true },
  });
}

describe("approveSuggestion and rejectSuggestion: re-check the owner and the pending status", () => {
  // Monday 13:00–14:00 is free: it only touches the 14:00 meeting.
  const FREE = ["2026-12-14T13:00:00", "2026-12-14T14:00:00"] as const;

  it("approving moves the owner's pending suggestion to approved and records the transition", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, ...FREE);

    expect(await approveSuggestion(ALICE, item.id, NOW)).toEqual({ status: "approved" });

    expect(await stored(item.id)).toEqual({
      status: "approved",
      transitions: [{ from: "pending", to: "approved", actorId: ALICE, at: NOW.toISOString() }],
    });
  });

  it("rejecting moves the owner's pending suggestion to rejected and records the transition", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, ...FREE);

    expect(await rejectSuggestion(ALICE, item.id, NOW)).toEqual({ status: "rejected" });

    expect(await stored(item.id)).toEqual({
      status: "rejected",
      transitions: [{ from: "pending", to: "rejected", actorId: ALICE, at: NOW.toISOString() }],
    });
  });

  it.each([
    ["approve", approveSuggestion],
    ["reject", rejectSuggestion],
  ])("%s fails for another user's suggestion and changes nothing", async (_, decide) => {
    const bobGoal = await goal(BOB, "Bob's goal");
    const bobs = await suggestion(BOB, bobGoal.id, ...FREE);

    await expect(decide(ALICE, bobs.id, NOW)).rejects.toThrow(ApprovalError);

    expect(await stored(bobs.id)).toEqual({ status: "pending", transitions: [] });
    expect(await db.auditEvent.count()).toBe(0);
  });

  it.each([
    ["approve", approveSuggestion],
    ["reject", rejectSuggestion],
  ])(
    "%s fails when the suggestion's goal belongs to someone else, and changes nothing",
    async (_, decide) => {
      // Not possible through the app, but the database has no composite key yet.
      const bobGoal = await goal(BOB, "Bob's goal");
      const mixed = await suggestion(ALICE, bobGoal.id, ...FREE);

      await expect(decide(ALICE, mixed.id, NOW)).rejects.toThrow(ApprovalError);

      expect(await stored(mixed.id)).toEqual({ status: "pending", transitions: [] });
    },
  );

  it("fails for a suggestion ID that doesn't exist", async () => {
    await expect(approveSuggestion(ALICE, "cjld2cjxh0000qzrmn831i7rn", NOW)).rejects.toThrow(
      ApprovalError,
    );
  });

  it.each(["approved", "rejected", "executed", "conflict"] as const)(
    "approve and reject fail for an item whose status is %s, and change nothing",
    async (status) => {
      const thesis = await goal(ALICE, "Thesis draft");
      const item = await suggestion(ALICE, thesis.id, ...FREE);
      await db.suggestion.update({ where: { id: item.id }, data: { status } });

      await expect(approveSuggestion(ALICE, item.id, NOW)).rejects.toThrow(ApprovalError);
      await expect(rejectSuggestion(ALICE, item.id, NOW)).rejects.toThrow(ApprovalError);

      expect(await stored(item.id)).toEqual({ status, transitions: [] });
    },
  );
});
