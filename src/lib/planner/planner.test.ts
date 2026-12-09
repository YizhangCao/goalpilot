import { describe, expect, it } from "vitest";
import { overlapsBusy, type TimeRange } from "@/lib/approval/queue";
import { deterministicPlanner, planBlocks, type PlannedBlock, type PlannerInput } from "./planner";

const GOAL_A = "cgoalalphaaaaa";
const GOAL_B = "cgoalbravobbbb";

const utc = (iso: string) => new Date(`${iso}Z`);

const range = (start: string, end: string): TimeRange => ({ start: utc(start), end: utc(end) });

/** Monday 2026-12-14, 09:00 UTC, with a 7-day planning window. */
function baseInput(overrides: Partial<PlannerInput> = {}): PlannerInput {
  const now = utc("2026-12-14T09:00:00");
  return {
    now,
    window: { start: now, end: utc("2026-12-21T09:00:00") },
    timeZone: "UTC",
    busy: [],
    pending: [],
    goals: [{ id: GOAL_A, targetDate: utc("2026-12-18T18:00:00"), progress: 0 }],
    ...overrides,
  };
}

function othersThan(blocks: readonly PlannedBlock[], index: number): TimeRange[] {
  return blocks.filter((_, other) => other !== index);
}

describe("no block overlaps a busy interval, a pending suggestion or another block", () => {
  const input = baseInput({
    busy: [range("2026-12-14T09:00:00", "2026-12-14T12:00:00")],
    pending: [range("2026-12-14T14:00:00", "2026-12-14T15:00:00")],
    goals: [
      { id: GOAL_A, targetDate: utc("2026-12-18T18:00:00"), progress: 0 },
      { id: GOAL_B, targetDate: utc("2026-12-19T18:00:00"), progress: 20 },
    ],
  });

  it("places at least one block when free time exists", () => {
    expect(planBlocks(input).blocks.length).toBeGreaterThan(0);
  });

  it("no block overlaps a busy interval", () => {
    for (const block of planBlocks(input).blocks) {
      expect(overlapsBusy(block, input.busy)).toBe(false);
    }
  });

  it("no block overlaps an existing pending suggestion", () => {
    for (const block of planBlocks(input).blocks) {
      expect(overlapsBusy(block, input.pending)).toBe(false);
    }
  });

  it("no two blocks overlap each other", () => {
    const { blocks } = planBlocks(input);
    blocks.forEach((block, index) => {
      expect(overlapsBusy(block, othersThan(blocks, index))).toBe(false);
    });
  });
});

describe("ranges that only touch at an edge don't overlap", () => {
  it("the earliest block starts exactly when a busy interval at the window start ends", () => {
    const input = baseInput({
      busy: [range("2026-12-14T09:00:00", "2026-12-14T12:00:00")],
    });
    const starts = planBlocks(input).blocks.map((block) => block.start.getTime());
    expect(starts.length).toBeGreaterThan(0);
    expect(Math.min(...starts)).toBe(utc("2026-12-14T12:00:00").getTime());
  });

  it("the earliest block starts exactly when a pending suggestion at the window start ends", () => {
    const input = baseInput({
      pending: [range("2026-12-14T09:00:00", "2026-12-14T12:00:00")],
    });
    const starts = planBlocks(input).blocks.map((block) => block.start.getTime());
    expect(starts.length).toBeGreaterThan(0);
    expect(Math.min(...starts)).toBe(utc("2026-12-14T12:00:00").getTime());
  });
});

describe("every block ends before the goal's target date", () => {
  it("cuts a block short so it ends at the target date", () => {
    const input = baseInput({
      busy: [range("2026-12-14T09:00:00", "2026-12-14T10:30:00")],
      goals: [{ id: GOAL_A, targetDate: utc("2026-12-14T11:00:00"), progress: 0 }],
    });
    const { blocks } = planBlocks(input);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block.end.getTime()).toBeLessThanOrEqual(utc("2026-12-14T11:00:00").getTime());
    }
  });

  it("gives no block to a goal whose target date has passed", () => {
    const input = baseInput({
      goals: [{ id: GOAL_A, targetDate: utc("2026-12-13T18:00:00"), progress: 0 }],
    });
    expect(planBlocks(input).blocks).toEqual([]);
  });
});

describe("deterministicPlanner", () => {
  it("resolves to the same result as planBlocks for the same input", async () => {
    const input = baseInput({
      busy: [range("2026-12-14T09:00:00", "2026-12-14T12:00:00")],
      pending: [range("2026-12-14T14:00:00", "2026-12-14T15:00:00")],
    });
    await expect(deterministicPlanner.plan(input)).resolves.toEqual(planBlocks(input));
  });
});
