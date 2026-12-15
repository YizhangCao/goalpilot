import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import type { TimeRange } from "@/lib/approval/queue";
import {
  deterministicPlanner,
  type PlannedBlock,
  type Planner,
  type PlannerInput,
} from "@/lib/planner/planner";
import { DEMO_TIME_ZONE, createDemoSource } from "@/server/calendar/demo";
import { db } from "@/server/db";
import { append, list } from "@/server/services/audit";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { PLANNING_DAYS, planWeek } from "./planner";

// append runs for real unless a test makes it fail.
vi.mock("@/server/services/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/services/audit")>();
  return { ...actual, append: vi.fn(actual.append) };
});

const ALICE = "owner-alice";
const BOB = "owner-bob";
// Monday 08:00 in the demo time zone. The demo week has class 10:00–11:30 today.
const NOW = new Date("2026-12-14T08:00:00-08:00");
const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW: TimeRange = { start: NOW, end: new Date(NOW.getTime() + PLANNING_DAYS * DAY_MS) };

const at = (local: string) => new Date(`${local}-08:00`);

async function goal(ownerId: string, title: string, targetDate: string, progress = 0) {
  return db.goal.create({
    data: { ownerId, title, targetDate: new Date(targetDate), progress },
  });
}

/** A planner that returns the given blocks, as a faulty or untrusted planner might. */
function fixedPlanner(blocks: PlannedBlock[]): Planner {
  return { plan: async () => ({ blocks, unplaced: [] }) };
}

function block(goalId: string, start: string, end: string, reason = "Free window"): PlannedBlock {
  return { goalId, start: at(start), end: at(end), reason };
}

async function savedFor(ownerId: string) {
  return db.suggestion.findMany({
    where: { ownerId },
    orderBy: { start: "asc" },
    select: { goalId: true, start: true, end: true, reason: true, status: true },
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

describe("planWeek: reads the chosen calendar source, runs the planner and saves only blocks that pass every check", () => {
  it("passes the chosen source's busy times for the next 7 days to the planner and logs the read", async () => {
    await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    const inputs: PlannerInput[] = [];
    const spy: Planner = {
      plan: async (input) => {
        inputs.push(input);
        return deterministicPlanner.plan(input);
      },
    };

    await planWeek(ALICE, NOW, spy);

    const demoBusy = await createDemoSource({ now: NOW, timeZone: DEMO_TIME_ZONE }).getBusy(
      ALICE,
      WINDOW,
    );
    expect(inputs).toHaveLength(1);
    expect(inputs[0].window).toEqual(WINDOW);
    expect(inputs[0].busy).toEqual(demoBusy);
    const reads = await list(ALICE, { type: "read" });
    expect(reads.map((r) => r.summary)).toEqual([
      {
        source: "demo",
        range: { start: WINDOW.start.toISOString(), end: WINDOW.end.toISOString() },
      },
    ]);
  });

  it("saves the deterministic planner's blocks as pending suggestions that miss every busy time", async () => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");

    expect(await planWeek(ALICE, NOW)).toMatchObject({ status: "planned" });

    const saved = await savedFor(ALICE);
    const demoBusy = await createDemoSource({ now: NOW, timeZone: DEMO_TIME_ZONE }).getBusy(
      ALICE,
      WINDOW,
    );
    expect(saved.length).toBeGreaterThan(0);
    for (const suggestion of saved) {
      expect(suggestion).toMatchObject({ goalId: thesis.id, status: "pending" });
      const overlaps = demoBusy.some((b) => b.start < suggestion.end && b.end > suggestion.start);
      expect(overlaps).toBe(false);
    }
    expect(await savedFor(BOB)).toEqual([]);
  });

  it("saves a block that passes every check", async () => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    const ok = block(thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");

    expect(await planWeek(ALICE, NOW, fixedPlanner([ok]))).toMatchObject({
      status: "planned",
      saved: 1,
    });
    expect(await savedFor(ALICE)).toEqual([{ ...ok, status: "pending" }]);
  });

  it.each([
    ["fails the suggestion schema (empty reason)", "schema"],
    ["fails the suggestion schema (goal ID isn't a cuid)", "not-a-cuid"],
    ["names a goal the owner doesn't have", "bob"],
    ["ends after its goal's target date", "late"],
    ["overlaps a busy time", "busy"],
    ["overlaps an existing pending suggestion", "pending"],
    ["overlaps an earlier block from the same run", "same-run"],
  ])("drops a block that %s and saves the rest", async (_name, kind) => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    const soon = await goal(ALICE, "Cover letter", "2026-12-15T00:00:00Z");
    const bobs = await goal(BOB, "Bob's goal", "2026-12-20T00:00:00Z");
    await db.suggestion.create({
      data: {
        ownerId: ALICE,
        goalId: thesis.id,
        start: at("2026-12-15T09:00:00"),
        end: at("2026-12-15T10:00:00"),
        reason: "Existing pending suggestion",
      },
    });
    const ok = block(thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");
    const bad: Record<string, PlannedBlock> = {
      schema: block(thesis.id, "2026-12-16T13:00:00", "2026-12-16T14:00:00", "  "),
      "not-a-cuid": block("not-a-cuid", "2026-12-16T13:00:00", "2026-12-16T14:00:00"),
      bob: block(bobs.id, "2026-12-16T13:00:00", "2026-12-16T14:00:00"),
      // The cover letter is due at 16:00 local on Dec 14.
      late: block(soon.id, "2026-12-14T15:30:00", "2026-12-14T16:30:00"),
      // Class is 10:00–11:30 on Dec 14.
      busy: block(thesis.id, "2026-12-14T10:30:00", "2026-12-14T11:30:00"),
      pending: block(thesis.id, "2026-12-15T09:30:00", "2026-12-15T10:30:00"),
      "same-run": block(thesis.id, "2026-12-14T13:30:00", "2026-12-14T14:30:00"),
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await planWeek(ALICE, NOW, fixedPlanner([ok, bad[kind]]));

    expect(result).toMatchObject({ status: "planned", saved: 1 });
    const saved = await savedFor(ALICE);
    expect(saved.filter((s) => s.reason !== "Existing pending suggestion")).toEqual([
      { ...ok, status: "pending" },
    ]);
    expect(await savedFor(BOB)).toEqual([]);
    warn.mockRestore();
  });

  it("a planner RangeError returns a generic error and saves nothing", async () => {
    await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    const throwing: Planner = {
      plan: async () => {
        throw new RangeError("invalid time zone");
      },
    };

    expect(await planWeek(ALICE, NOW, throwing)).toEqual({ status: "error" });
    expect(await savedFor(ALICE)).toEqual([]);
  });
});

describe("planWeek: with no calendar source chosen, nothing is planned", () => {
  it("returns not_connected without reading a calendar, running the planner or saving anything", async () => {
    await setCalendarSourceChoice(ALICE, { source: "none" });
    await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    const plan = vi.fn(deterministicPlanner.plan);

    expect(await planWeek(ALICE, NOW, { plan })).toEqual({ status: "not_connected" });

    expect(plan).not.toHaveBeenCalled();
    expect(await savedFor(ALICE)).toEqual([]);
    expect(await list(ALICE)).toEqual([]);
  });
});

describe("planWeek: with the uploaded calendar (#28)", () => {
  beforeEach(async () => {
    await db.icsImport.deleteMany();
    await setCalendarSourceChoice(ALICE, { source: "ics" });
  });

  async function imported(rangeEnd: Date, busy: TimeRange[] = []) {
    await db.icsImport.create({
      data: {
        ownerId: ALICE,
        importedAt: NOW,
        rangeStart: NOW,
        rangeEnd,
        intervals: { create: busy },
      },
    });
  }

  it("plans around the imported busy times", async () => {
    // Busy for the whole planning week: no free time at all.
    await imported(new Date(NOW.getTime() + 31 * DAY_MS), [WINDOW]);
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");

    expect(await planWeek(ALICE, NOW)).toMatchObject({
      status: "planned",
      saved: 0,
      noFreeTime: [{ goalId: thesis.id }],
    });
  });

  it.each([
    ["nothing was imported", null],
    ["the import ends inside the planning week", new Date(NOW.getTime() + 3 * DAY_MS)],
  ])(
    "returns not_connected when %s, so the user is asked to upload again, and plans nothing",
    async (_, rangeEnd) => {
      if (rangeEnd) await imported(rangeEnd);
      await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
      const plan = vi.fn(deterministicPlanner.plan);

      expect(await planWeek(ALICE, NOW, { plan })).toEqual({ status: "not_connected" });

      expect(plan).not.toHaveBeenCalled();
      expect(await savedFor(ALICE)).toEqual([]);
      expect(await list(ALICE, { type: "suggestion" })).toEqual([]);
    },
  );
});

describe("planWeek: goals with no free time are listed, and nothing is saved for them", () => {
  it("lists a goal with no free time before its target date and saves no block for it", async () => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    // Due 09:20 local today: only 20 free minutes after 09:00, under the 30-minute minimum.
    const urgent = await goal(ALICE, "Cover letter", "2026-12-14T17:20:00Z");

    const result = await planWeek(ALICE, NOW);

    expect(result).toMatchObject({
      status: "planned",
      noFreeTime: [{ goalId: urgent.id, title: "Cover letter", targetDate: urgent.targetDate }],
    });
    const saved = await savedFor(ALICE);
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((s) => s.goalId === thesis.id)).toBe(true);
  });
});

describe("planWeek: goals already in the queue aren't planned again (#71)", () => {
  async function suggestionsInWindow(goalId: string) {
    return db.suggestion.count({ where: { ownerId: ALICE, goalId, start: { gte: NOW } } });
  }

  it("running planWeek twice adds no suggestions for goals that already have pending ones in the window", async () => {
    await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    await goal(ALICE, "Essay", "2026-12-19T00:00:00Z");
    expect(await planWeek(ALICE, NOW)).toMatchObject({ status: "planned" });
    const afterFirstRun = await savedFor(ALICE);
    expect(afterFirstRun.length).toBeGreaterThan(0);

    expect(await planWeek(ALICE, NOW)).toEqual({ status: "planned", saved: 0, noFreeTime: [] });
    expect(await savedFor(ALICE)).toEqual(afterFirstRun);
  }, 30_000); // Two full planning runs against the test database.

  it("a goal with no pending suggestion in the window is still planned on a later run", async () => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    await planWeek(ALICE, NOW);
    const thesisBlocks = await suggestionsInWindow(thesis.id);
    // Added after the first run: no suggestion at all.
    const essay = await goal(ALICE, "Essay", "2026-12-19T00:00:00Z");
    // Its only pending suggestion ended before the window starts.
    const letter = await goal(ALICE, "Cover letter", "2026-12-20T00:00:00Z");
    await db.suggestion.create({
      data: {
        ownerId: ALICE,
        goalId: letter.id,
        start: at("2026-12-13T09:00:00"),
        end: at("2026-12-13T10:00:00"),
        reason: "Pending suggestion from last week",
      },
    });

    await planWeek(ALICE, NOW);

    expect(await suggestionsInWindow(essay.id)).toBeGreaterThan(0);
    expect(await suggestionsInWindow(letter.id)).toBeGreaterThan(0);
    expect(await suggestionsInWindow(thesis.id)).toBe(thesisBlocks);
  }, 30_000); // Two full planning runs against the test database.
});

describe("planWeek: approved slots are never suggested again (#71)", () => {
  async function approved(goalId: string, start: string, end: string) {
    return db.suggestion.create({
      data: {
        ownerId: ALICE,
        goalId,
        start: at(start),
        end: at(end),
        reason: "Approved suggestion",
        status: "approved",
      },
    });
  }

  it("never suggests a slot covered by an approved suggestion", async () => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    // The first free hour of the week: the planner's first pick without the approval.
    const taken = await approved(thesis.id, "2026-12-14T09:00:00", "2026-12-14T10:00:00");

    expect(await planWeek(ALICE, NOW)).toMatchObject({ status: "planned" });

    const saved = (await savedFor(ALICE)).filter((s) => s.status === "pending");
    expect(saved.length).toBeGreaterThan(0);
    for (const suggestion of saved) {
      expect(suggestion.start < taken.end && suggestion.end > taken.start).toBe(false);
    }
  });

  it("drops a block that overlaps an approved suggestion", async () => {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    await approved(thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const again = block(thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00");
    expect(await planWeek(ALICE, NOW, fixedPlanner([again]))).toMatchObject({
      status: "planned",
      saved: 0,
    });
    expect((await savedFor(ALICE)).map((s) => s.status)).toEqual(["approved"]);
    warn.mockRestore();
  });
});

describe("planWeek: each saved block becomes a pending suggestion plus a suggestion audit row in the same transaction", () => {
  async function twoBlocks() {
    const thesis = await goal(ALICE, "Thesis draft", "2026-12-20T00:00:00Z");
    const essay = await goal(ALICE, "Essay", "2026-12-19T00:00:00Z");
    return [
      block(thesis.id, "2026-12-14T13:00:00", "2026-12-14T14:00:00"),
      block(essay.id, "2026-12-15T13:00:00", "2026-12-15T14:00:00"),
    ];
  }

  it("each saved suggestion has a suggestion audit row with its ID, goal and range, all the owner's", async () => {
    const blocks = await twoBlocks();

    await planWeek(ALICE, NOW, fixedPlanner(blocks));

    const suggestions = await db.suggestion.findMany({ where: { ownerId: ALICE } });
    const rows = await list(ALICE, { type: "suggestion" });
    expect(rows.map((row) => row.summary)).toEqual(
      expect.arrayContaining(
        suggestions.map((s) => ({
          suggestionId: s.id,
          goalId: s.goalId,
          range: { start: s.start.toISOString(), end: s.end.toISOString() },
        })),
      ),
    );
    expect(rows).toHaveLength(2);
    // The IDs in each summary belong to the owner: her suggestion, for her goal.
    const aliceGoalIds = (await db.goal.findMany({ where: { ownerId: ALICE } })).map((g) => g.id);
    for (const row of rows) {
      const summary = row.summary as { suggestionId: string; goalId: string };
      const suggestion = await db.suggestion.findFirst({
        where: { id: summary.suggestionId, ownerId: ALICE },
      });
      expect(suggestion?.goalId).toBe(summary.goalId);
      expect(aliceGoalIds).toContain(summary.goalId);
    }
    expect(await list(BOB)).toEqual([]);
  });

  it("if a suggestion audit row can't be written, no suggestion from the run is saved", async () => {
    const blocks = await twoBlocks();
    const real = vi.mocked(append).getMockImplementation()!;
    let suggestionRows = 0;
    vi.mocked(append).mockImplementation(async (tx, owner, input) => {
      // The calendar read is audited normally; the second suggestion row fails.
      if (input.type === "suggestion" && ++suggestionRows === 2) throw new Error("audit down");
      return real(tx, owner, input);
    });

    try {
      await expect(planWeek(ALICE, NOW, fixedPlanner(blocks))).rejects.toThrow("audit down");
    } finally {
      vi.mocked(append).mockImplementation(real);
    }

    expect(await savedFor(ALICE)).toEqual([]);
    expect(await list(ALICE, { type: "suggestion" })).toEqual([]);
  });
});
