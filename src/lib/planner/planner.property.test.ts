import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { overlapsBusy, type TimeRange } from "@/lib/approval/queue";
import { GOAL_STATUSES } from "@/lib/schemas/goal";
import { planBlocks, type PlannerGoal, type PlannerInput } from "./planner";

const MINUTE = 60_000;
const QUARTER = 15 * MINUTE;
const DAY = 24 * 60 * MINUTE;
const QUARTERS_PER_DAY = 96;

const NUM_RUNS = 200;

// `now` between 2026-01-01 and 2027-12-31, on a 15-minute step.
const NOW_MIN = Date.UTC(2026, 0, 1);
const NOW_MAX = Date.UTC(2027, 11, 31);

const nowArb = fc
  .integer({ min: 0, max: Math.floor((NOW_MAX - NOW_MIN) / QUARTER) })
  .map((quarters) => new Date(NOW_MIN + quarters * QUARTER));

const windowDaysArb = fc.integer({ min: 1, max: 7 });

const timeZoneArb = fc.constantFrom("UTC", "America/New_York", "Asia/Kolkata", "Europe/London");

/**
 * An interval as offsets from `now`, in 15-minute steps: it may start up to a day before `now`
 * and up to a day after the longest window, and lasts 15 minutes to 10 hours. Generated
 * intervals often overlap each other or touch at an edge.
 */
const relativeIntervalArb = fc.record({
  startQuarters: fc.integer({ min: -QUARTERS_PER_DAY, max: 8 * QUARTERS_PER_DAY }),
  lengthQuarters: fc.integer({ min: 1, max: 40 }),
});

const intervalsArb = fc.array(relativeIntervalArb, { maxLength: 25 });

// Cuids that z.cuid() accepts: "c" followed by at least 8 non-space, non-hyphen characters.
const goalIdArb = fc.stringMatching(/^[a-z]{8}$/).map((suffix) => `cgoal${suffix}`);

/** Target date as an offset from `now`: before, inside or after the window. */
const relativeGoalArb = fc.record({
  id: goalIdArb,
  targetQuarters: fc.integer({ min: -2 * QUARTERS_PER_DAY, max: 10 * QUARTERS_PER_DAY }),
  progress: fc.integer({ min: 0, max: 100 }),
  status: fc.option(fc.constantFrom(...GOAL_STATUSES), { nil: undefined }),
});

const goalsArb = fc.uniqueArray(relativeGoalArb, {
  minLength: 1,
  maxLength: 4,
  selector: (goal) => goal.id,
});

function toRange(
  now: Date,
  interval: { startQuarters: number; lengthQuarters: number },
): TimeRange {
  const start = new Date(now.getTime() + interval.startQuarters * QUARTER);
  return { start, end: new Date(start.getTime() + interval.lengthQuarters * QUARTER) };
}

const plannerInputArb: fc.Arbitrary<PlannerInput> = fc
  .record({
    now: nowArb,
    windowDays: windowDaysArb,
    timeZone: timeZoneArb,
    busy: intervalsArb,
    pending: intervalsArb,
    goals: goalsArb,
  })
  .map(({ now, windowDays, timeZone, busy, pending, goals }) => ({
    now,
    window: { start: now, end: new Date(now.getTime() + windowDays * DAY) },
    timeZone,
    busy: busy.map((interval) => toRange(now, interval)),
    pending: pending.map((interval) => toRange(now, interval)),
    goals: goals.map((goal): PlannerGoal => ({
      id: goal.id,
      targetDate: new Date(now.getTime() + goal.targetQuarters * QUARTER),
      progress: goal.progress,
      ...(goal.status === undefined ? {} : { status: goal.status }),
    })),
  }));

describe("no overlap with busy intervals", () => {
  it("no block overlaps a busy interval, a pending suggestion or another block", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const { blocks } = planBlocks(input);
        blocks.forEach((block, index) => {
          expect(overlapsBusy(block, input.busy)).toBe(false);
          expect(overlapsBusy(block, input.pending)).toBe(false);
          const others = blocks.filter((_, other) => other !== index);
          expect(overlapsBusy(block, others)).toBe(false);
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("every block ends before the goal's target date", () => {
  it("every block ends no later than its goal's target date", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        for (const block of planBlocks(input).blocks) {
          const goal = input.goals.find((candidate) => candidate.id === block.goalId);
          expect(goal).toBeDefined();
          expect(block.end.getTime()).toBeLessThanOrEqual(goal!.targetDate.getTime());
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
