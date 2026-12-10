import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { overlapsBusy, type TimeRange } from "@/lib/approval/queue";
import { GOAL_STATUSES } from "@/lib/schemas/goal";
import { agentSuggestionSchema, checkSuggestionAgainstGoals } from "@/lib/schemas/suggestion";
import { planBlocks, type PlannedBlock, type PlannerGoal, type PlannerInput } from "./planner";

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

const pad = (value: number) => String(value).padStart(2, "0");

/** Custom working hours ("HH:MM", on the half hour), or none for the 09:00–18:00 default. */
const workingHoursArb = fc.option(
  fc
    .record({
      startHalves: fc.integer({ min: 12, max: 24 }),
      lengthHalves: fc.integer({ min: 2, max: 20 }),
    })
    .map(({ startHalves, lengthHalves }) => {
      const toTime = (halves: number) =>
        `${pad(Math.floor(halves / 2))}:${halves % 2 ? "30" : "00"}`;
      return { start: toTime(startHalves), end: toTime(startHalves + lengthHalves) };
    }),
  { nil: undefined },
);

const plannerInputArb: fc.Arbitrary<PlannerInput> = fc
  .record({
    now: nowArb,
    windowDays: windowDaysArb,
    timeZone: timeZoneArb,
    workingHours: workingHoursArb,
    busy: intervalsArb,
    pending: intervalsArb,
    goals: goalsArb,
  })
  .map(({ now, windowDays, timeZone, workingHours, busy, pending, goals }) => ({
    now,
    window: { start: now, end: new Date(now.getTime() + windowDays * DAY) },
    timeZone,
    ...(workingHours === undefined ? {} : { workingHours }),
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

/** A date's local calendar day and minutes since local midnight in a time zone. */
function localTime(date: Date, timeZone: string): { day: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

describe("blocks within working hours", () => {
  it("every block lies inside one day's working hours, the window and after now", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const hours = input.workingHours ?? { start: "09:00", end: "18:00" };
        for (const block of planBlocks(input).blocks) {
          const start = localTime(block.start, input.timeZone);
          // The end is checked as the last minute inside the block, so 18:00 counts as that day.
          const end = localTime(new Date(block.end.getTime() - MINUTE), input.timeZone);
          expect(end.day).toBe(start.day);
          expect(start.minutes).toBeGreaterThanOrEqual(toMinutes(hours.start));
          expect(end.minutes + 1).toBeLessThanOrEqual(toMinutes(hours.end));
          expect(block.start.getTime()).toBeGreaterThanOrEqual(input.now.getTime());
          expect(block.start.getTime()).toBeGreaterThanOrEqual(input.window.start.getTime());
          expect(block.end.getTime()).toBeLessThanOrEqual(input.window.end.getTime());
        }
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

describe("blocks have a sensible size", () => {
  it("every block is 30 to 60 minutes long", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        for (const block of planBlocks(input).blocks) {
          const length = (block.end.getTime() - block.start.getTime()) / MINUTE;
          expect(length).toBeGreaterThanOrEqual(30);
          expect(length).toBeLessThanOrEqual(60);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("each goal gets at most one block per local day", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const keys = planBlocks(input).blocks.map(
          (block) => `${block.goalId} ${localTime(block.start, input.timeZone).day}`,
        );
        expect(new Set(keys).size).toBe(keys.length);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("urgency order", () => {
  it("the result does not depend on the order the goals are listed in", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const reversed = { ...input, goals: [...input.goals].reverse() };
        expect(planBlocks(reversed)).toEqual(planBlocks(input));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("need follows remaining progress", () => {
  it("a goal's planned time never exceeds its share of the 10-hour budget", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const { blocks, unplaced } = planBlocks(input);
        for (const goal of input.goals) {
          const planned = blocks
            .filter((block) => block.goalId === goal.id)
            .reduce((sum, block) => sum + block.end.getTime() - block.start.getTime(), 0);
          // Multiply before dividing so the share stays a whole number of milliseconds.
          expect(planned).toBeLessThanOrEqual(((100 - goal.progress) * 10 * 60 * MINUTE) / 100);
          if (goal.progress >= 100 || goal.status === "done") {
            expect(planned).toBe(0);
            expect(unplaced.some((item) => item.goalId === goal.id)).toBe(false);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("reasons from facts only", () => {
  it("every reason is a short template that names the progress left", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        for (const block of planBlocks(input).blocks) {
          const goal = input.goals.find((candidate) => candidate.id === block.goalId)!;
          expect(block.reason.length).toBeGreaterThan(0);
          expect(block.reason.length).toBeLessThanOrEqual(280);
          expect(block.reason).toContain(`${100 - goal.progress}% left`);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

/** A deep copy with fresh Date objects, so nothing is shared with the original input. */
function copyInput(input: PlannerInput): PlannerInput {
  return structuredClone(input);
}

describe("deterministic", () => {
  it("the same input always gives deep-equal output", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const first = planBlocks(input);
        expect(planBlocks(input)).toEqual(first);
        expect(planBlocks(copyInput(input))).toEqual(first);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("never changes its input", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const before = copyInput(input);
        planBlocks(input);
        expect(input).toEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

/** A planned block as the planner service would hand it to the suggestion schema. */
const asSuggestionInput = (block: PlannedBlock) => ({
  goalId: block.goalId,
  start: block.start.toISOString(),
  end: block.end.toISOString(),
  reason: block.reason,
});

describe("output passes the existing guards", () => {
  it("every block parses with the suggestion schema", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        for (const block of planBlocks(input).blocks) {
          expect(agentSuggestionSchema.safeParse(asSuggestionInput(block)).success).toBe(true);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("every block passes checkSuggestionAgainstGoals", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        for (const block of planBlocks(input).blocks) {
          const parsed = agentSuggestionSchema.parse(asSuggestionInput(block));
          expect(checkSuggestionAgainstGoals(parsed, input.goals)).toEqual({
            success: true,
            data: parsed,
          });
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

const isUnfinished = (goal: PlannerGoal) => goal.status !== "done" && goal.progress <= 90;

describe("no suggestion when there's no free time", () => {
  it("a goal due less than 30 minutes after now gets no block and is unplaced", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const result = planBlocks(input);
        for (const goal of input.goals.filter(isUnfinished)) {
          if (goal.targetDate.getTime() >= input.now.getTime() + 30 * MINUTE) continue;
          expect(result.blocks.filter((block) => block.goalId === goal.id)).toEqual([]);
          expect(result.unplaced).toContainEqual({ goalId: goal.id, reason: "no_free_time" });
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("a fully busy calendar returns no blocks and lists every unfinished goal", () => {
    fc.assert(
      fc.property(plannerInputArb, (generated) => {
        const input = { ...generated, busy: [generated.window] };
        const result = planBlocks(input);
        expect(result.blocks).toEqual([]);
        for (const goal of input.goals.filter(isUnfinished)) {
          expect(result.unplaced).toContainEqual({ goalId: goal.id, reason: "no_free_time" });
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("an unplaced goal has no block", () => {
    fc.assert(
      fc.property(plannerInputArb, (input) => {
        const result = planBlocks(input);
        for (const { goalId, reason } of result.unplaced) {
          expect(reason).toBe("no_free_time");
          expect(result.blocks.some((block) => block.goalId === goalId)).toBe(false);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
