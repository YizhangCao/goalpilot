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
import { list } from "@/server/services/audit";
import { setCalendarSourceChoice } from "@/server/services/calendar-settings";
import { PLANNING_DAYS, planWeek } from "./planner";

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
