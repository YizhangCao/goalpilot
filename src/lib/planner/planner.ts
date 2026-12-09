import type { TimeRange } from "@/lib/approval/queue";
import type { GoalStatus } from "@/lib/schemas/goal";

/** Local working hours as "HH:MM", in the user's time zone. */
export interface WorkingHours {
  start: string;
  end: string;
}

export interface PlannerGoal {
  id: string;
  targetDate: Date;
  progress: number;
  status?: GoalStatus;
}

export interface PlannerSettings {
  minBlockMinutes?: number;
  blockMinutes?: number;
  effortHours?: number;
}

export interface PlannerInput {
  now: Date;
  window: TimeRange;
  timeZone: string;
  workingHours?: WorkingHours;
  busy: readonly TimeRange[];
  pending: readonly TimeRange[];
  goals: readonly PlannerGoal[];
  settings?: PlannerSettings;
}

export interface PlannedBlock {
  goalId: string;
  start: Date;
  end: Date;
  reason: string;
}

export interface PlanResult {
  blocks: PlannedBlock[];
  unplaced: { goalId: string; reason: "no_free_time" }[];
}

export interface Planner {
  plan(input: PlannerInput): Promise<PlanResult>;
}

const MINUTE = 60_000;
const BLOCK_MINUTES = 60;

/** Sorts ranges by start and merges those that overlap or touch. */
function merge(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = ranges
    .filter((range) => range.start < range.end)
    .map((range) => ({ start: range.start.getTime(), end: range.end.getTime() }))
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged.map((range) => ({ start: new Date(range.start), end: new Date(range.end) }));
}

/** The parts of `range` not covered by any of the merged, sorted `taken` ranges. */
function subtract(range: TimeRange, taken: readonly TimeRange[]): TimeRange[] {
  const free: TimeRange[] = [];
  let cursor = range.start;
  for (const block of taken) {
    if (block.end <= cursor || block.start >= range.end) continue;
    if (block.start > cursor) free.push({ start: cursor, end: block.start });
    if (block.end > cursor) cursor = block.end;
  }
  if (cursor < range.end) free.push({ start: cursor, end: range.end });
  return free;
}

/** Drafts time blocks for the goals in the free time of the window. Pure: no I/O, no clock. */
export function planBlocks(input: PlannerInput): PlanResult {
  const taken = merge([...input.busy, ...input.pending]);
  const free = subtract(input.window, taken);
  const blocks: PlannedBlock[] = [];

  for (const goal of input.goals) {
    // A slot that straddles the target date is cut at it.
    const slot = free.find(
      (candidate) => candidate.start < candidate.end && candidate.start < goal.targetDate,
    );
    if (!slot) continue;
    const end = new Date(
      Math.min(
        slot.start.getTime() + BLOCK_MINUTES * MINUTE,
        slot.end.getTime(),
        goal.targetDate.getTime(),
      ),
    );
    blocks.push({ goalId: goal.id, start: slot.start, end, reason: "Free time" });
    slot.start = end;
  }

  return { blocks, unplaced: [] };
}

export const deterministicPlanner: Planner = {
  plan: async (input) => planBlocks(input),
};
