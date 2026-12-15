import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";
import { append, list } from "@/server/services/audit";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import {
  ApprovalError,
  approveSuggestion,
  CalendarNotConnectedError,
  listQueue,
  rejectSuggestion,
} from "./approval";

// append runs for real unless a test makes it fail.
vi.mock("@/server/services/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/services/audit")>();
  return { ...actual, append: vi.fn(actual.append) };
});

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

describe("approveSuggestion: re-checks the slot against current busy times first", () => {
  it("marks the item conflict, not approved, when the slot now overlaps a busy time", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    // Overlaps Monday's 14:00–15:00 demo meeting.
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:30:00", "2026-12-14T14:30:00");

    expect(await approveSuggestion(ALICE, item.id, NOW)).toEqual({ status: "conflict" });

    expect(await stored(item.id)).toEqual({
      status: "conflict",
      transitions: [{ from: "pending", to: "conflict", actorId: ALICE, at: NOW.toISOString() }],
    });
  });

  it("reads the slot's range from the owner's calendar source through the audited path", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");

    await approveSuggestion(ALICE, item.id, NOW);

    const reads = await db.auditEvent.findMany({ where: { ownerId: ALICE, type: "read" } });
    expect(reads.map((r) => r.summary)).toEqual([
      {
        source: "demo",
        range: { start: item.start.toISOString(), end: item.end.toISOString() },
      },
    ]);
  });

  it("fails closed with no calendar source: the item stays pending and nothing is read", async () => {
    await setCalendarSourceChoice(ALICE, { source: "none" });
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");

    await expect(approveSuggestion(ALICE, item.id, NOW)).rejects.toThrow(CalendarNotConnectedError);

    expect(await stored(item.id)).toEqual({ status: "pending", transitions: [] });
    expect(await db.auditEvent.count({ where: { type: "read" } })).toBe(0);
  });

  it("reject needs no calendar: it works with no source and reads nothing", async () => {
    await setCalendarSourceChoice(ALICE, { source: "none" });
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:30:00", "2026-12-14T14:30:00");

    expect(await rejectSuggestion(ALICE, item.id, NOW)).toEqual({ status: "rejected" });
    expect(await db.auditEvent.count({ where: { type: "read" } })).toBe(0);
  });
});

describe("approveSuggestion: with the uploaded calendar (#28)", () => {
  const COVERED_UNTIL = new Date(NOW.getTime() + 31 * 24 * 60 * 60 * 1000);

  beforeEach(async () => {
    await db.icsImport.deleteMany();
    await setCalendarSourceChoice(ALICE, { source: "ics" });
  });

  async function imported(busy: { start: Date; end: Date }[] = []) {
    await db.icsImport.create({
      data: {
        ownerId: ALICE,
        importedAt: NOW,
        rangeStart: NOW,
        rangeEnd: COVERED_UNTIL,
        intervals: { create: busy },
      },
    });
  }

  it("approves when the import has no busy time in the slot", async () => {
    await imported();
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");

    expect(await approveSuggestion(ALICE, item.id, NOW)).toEqual({ status: "approved" });
  });

  it("marks the item conflict when an imported busy time overlaps the slot", async () => {
    await imported([{ start: at("2026-12-14T13:30:00"), end: at("2026-12-14T15:00:00") }]);
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");

    expect(await approveSuggestion(ALICE, item.id, NOW)).toEqual({ status: "conflict" });
  });

  it("fails closed when nothing was imported: CalendarNotConnectedError, and the item stays pending", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const item = await suggestion(ALICE, thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");

    await expect(approveSuggestion(ALICE, item.id, NOW)).rejects.toThrow(CalendarNotConnectedError);

    expect(await stored(item.id)).toEqual({ status: "pending", transitions: [] });
    expect(await db.auditEvent.count({ where: { type: "decision" } })).toBe(0);
  });
});

describe("every approve, reject or conflict appends a decision audit row in the same transaction", () => {
  const decisions = async () =>
    (await list(ALICE, { type: "decision" })).map((event) => event.summary);

  it.each([
    ["approve", "approved", "2026-12-14T13:00:00", "2026-12-14T14:00:00"],
    ["reject", "rejected", "2026-12-14T13:00:00", "2026-12-14T14:00:00"],
    ["approve", "conflict", "2026-12-14T13:30:00", "2026-12-14T14:30:00"],
  ] as const)(
    "%s ending as %s appends one decision row with the suggestion ID",
    async (action, decision, start, end) => {
      const thesis = await goal(ALICE, "Thesis draft");
      const item = await suggestion(ALICE, thesis.id, start, end);

      await (action === "approve" ? approveSuggestion : rejectSuggestion)(ALICE, item.id, NOW);

      expect(await decisions()).toEqual([{ suggestionId: item.id, decision }]);
      expect(await list(BOB)).toEqual([]);
    },
  );

  it.each([
    ["approving a free slot", "approve", "2026-12-14T13:00:00", "2026-12-14T14:00:00"],
    ["rejecting", "reject", "2026-12-14T13:00:00", "2026-12-14T14:00:00"],
    ["approving a busy slot", "approve", "2026-12-14T13:30:00", "2026-12-14T14:30:00"],
  ] as const)(
    "if the decision row can't be written, %s leaves the item pending",
    async (_, action, start, end) => {
      const thesis = await goal(ALICE, "Thesis draft");
      const item = await suggestion(ALICE, thesis.id, start, end);
      const real = vi.mocked(append).getMockImplementation()!;
      vi.mocked(append).mockImplementation(async (tx, owner, input) => {
        // The calendar read is audited normally; the decision row fails.
        if (input.type === "decision") throw new Error("audit down");
        return real(tx, owner, input);
      });

      try {
        await expect(
          (action === "approve" ? approveSuggestion : rejectSuggestion)(ALICE, item.id, NOW),
        ).rejects.toThrow("audit down");
      } finally {
        vi.mocked(append).mockImplementation(real);
      }

      expect(await stored(item.id)).toEqual({ status: "pending", transitions: [] });
      expect(await decisions()).toEqual([]);
    },
  );
});

describe("listQueue: decided suggestions keep their final status and decision time", () => {
  it("lists the owner's decided suggestions, latest decision first, with status and decision time", async () => {
    const thesis = await goal(ALICE, "Thesis draft");
    const approved = await suggestion(
      ALICE,
      thesis.id,
      "2026-12-14T13:00:00",
      "2026-12-14T14:00:00",
    );
    const rejected = await suggestion(
      ALICE,
      thesis.id,
      "2026-12-15T13:00:00",
      "2026-12-15T14:00:00",
    );
    const stillPending = await suggestion(
      ALICE,
      thesis.id,
      "2026-12-16T13:00:00",
      "2026-12-16T14:00:00",
    );
    const later = new Date(NOW.getTime() + 60 * 60 * 1000);
    await approveSuggestion(ALICE, approved.id, NOW);
    await rejectSuggestion(ALICE, rejected.id, later);
    const bobGoal = await goal(BOB, "Bob's goal");
    const bobs = await suggestion(BOB, bobGoal.id, "2026-12-14T09:00:00", "2026-12-14T10:00:00");
    await db.suggestion.update({ where: { id: bobs.id }, data: { status: "rejected" } });

    const { pending, decided } = await listQueue(ALICE);

    expect(pending.map((item) => item.id)).toEqual([stillPending.id]);
    expect(decided).toEqual([
      {
        id: rejected.id,
        goalTitle: "Thesis draft",
        start: rejected.start,
        end: rejected.end,
        reason: rejected.reason,
        status: "rejected",
        decidedAt: later,
      },
      {
        id: approved.id,
        goalTitle: "Thesis draft",
        start: approved.start,
        end: approved.end,
        reason: approved.reason,
        status: "approved",
        decidedAt: NOW,
      },
    ]);
  });
});
