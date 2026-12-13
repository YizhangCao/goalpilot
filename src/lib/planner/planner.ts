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

export const DEFAULT_WORKING_HOURS: WorkingHours = { start: "09:00", end: "18:00" };

export const DEFAULT_MIN_BLOCK_MINUTES = 30;
export const DEFAULT_EFFORT_HOURS = 10;

const MINUTE = 60_000;
const BLOCK_MINUTES = 60;

type Formatter = Intl.DateTimeFormat;

function formatterFor(timeZone: string): Formatter {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  });
}

/** The wall-clock fields of an instant in the formatter's time zone. */
function localFields(instant: number, format: Formatter) {
  const fields: Record<string, number> = {};
  for (const part of format.formatToParts(instant)) {
    if (part.type !== "literal") fields[part.type] = Number(part.value);
  }
  return fields as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
}

/** The zone's offset from UTC at an instant, in milliseconds. */
function offsetAt(instant: number, format: Formatter): number {
  const f = localFields(instant, format);
  const wholeSeconds = Math.floor(instant / 1000) * 1000;
  return Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second) - wholeSeconds;
}

/** The instant of a local date and time of day. Checked twice so a DST change between guesses is caught. */
function localToInstant(
  day: { year: number; month: number; day: number },
  minutes: number,
  format: Formatter,
): number {
  const asUtc = Date.UTC(day.year, day.month - 1, day.day, 0, minutes);
  const first = asUtc - offsetAt(asUtc, format);
  return asUtc - offsetAt(first, format);
}

function parseTime(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** A time range on one local calendar day ("YYYY-M-D" in the user's time zone). */
interface DayRange extends TimeRange {
  day: string;
}

/** Each local day's working hours that fall inside `range`, in order. */
function workingRanges(range: TimeRange, hours: WorkingHours, format: Formatter): DayRange[] {
  const startMinutes = parseTime(hours.start);
  const endMinutes = parseTime(hours.end);

  const first = localFields(range.start.getTime(), format);
  const ranges: DayRange[] = [];
  for (let offset = 0; ; offset++) {
    const date = new Date(Date.UTC(first.year, first.month - 1, first.day + offset));
    const day = {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
    };
    const start = localToInstant(day, startMinutes, format);
    if (start >= range.end.getTime()) break;
    const end = localToInstant(day, endMinutes, format);
    const clipped = {
      day: `${day.year}-${day.month}-${day.day}`,
      start: new Date(Math.max(start, range.start.getTime())),
      end: new Date(Math.min(end, range.end.getTime())),
    };
    if (clipped.start < clipped.end) ranges.push(clipped);
  }
  return ranges;
}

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

/** Earliest target date first, then more remaining progress, then the lower ID: always one order. */
function byUrgency(goals: readonly PlannerGoal[]): PlannerGoal[] {
  return [...goals].sort(
    (a, b) =>
      a.targetDate.getTime() - b.targetDate.getTime() ||
      a.progress - b.progress ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

const DAY = 24 * 60 * MINUTE;

/** The local calendar date of an instant, as UTC midnight of that date, for counting days. */
function localMidnight(instant: Date, format: Formatter): number {
  const f = localFields(instant.getTime(), format);
  return Date.UTC(f.year, f.month - 1, f.day);
}

/**
 * A short reason built only from numbers the planner used, for example
 * "Free 2-hour window, deadline in 3 days, 40% left". Never from calendar text.
 */
function reasonFor(freeLength: number, goal: PlannerGoal, now: Date, format: Formatter): string {
  const minutes = Math.floor(freeLength / MINUTE);
  const size = minutes % 60 === 0 ? `${minutes / 60}-hour` : `${minutes}-minute`;
  const days = Math.round(
    (localMidnight(goal.targetDate, format) - localMidnight(now, format)) / DAY,
  );
  const deadline =
    days === 0 ? "deadline today" : `deadline in ${days} ${days === 1 ? "day" : "days"}`;
  return `Free ${size} window, ${deadline}, ${100 - goal.progress}% left`;
}

/** The longest planning window the planner accepts, so a run stays small (docs/security.md A04). */
export const MAX_WINDOW_DAYS = 31;

const isValidDate = (date: Date) => Number.isFinite(date.getTime());
const isPositive = (value: number) => Number.isFinite(value) && value > 0;

/** "HH:MM" from 00:00 to 23:59. */
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Fails closed on input the planner can't plan from safely. Messages are fixed and never echo
 * the input, so callers can log them.
 */
function assertValidInput(input: PlannerInput): void {
  const { now, window } = input;
  if (
    !isValidDate(now) ||
    !isValidDate(window.start) ||
    !isValidDate(window.end) ||
    window.end <= window.start ||
    window.end.getTime() - window.start.getTime() > MAX_WINDOW_DAYS * DAY
  ) {
    throw new RangeError("Invalid planning window");
  }
  const hours = input.workingHours ?? DEFAULT_WORKING_HOURS;
  if (
    !TIME_OF_DAY.test(hours.start) ||
    !TIME_OF_DAY.test(hours.end) ||
    parseTime(hours.start) >= parseTime(hours.end)
  ) {
    throw new RangeError("Invalid working hours");
  }
  // An empty range (start >= end) is harmless and skipped later; a broken date is not.
  if (
    [...input.busy, ...input.pending].some(
      (range) => !isValidDate(range.start) || !isValidDate(range.end),
    )
  ) {
    throw new RangeError("Invalid busy or pending range");
  }
  const { minBlockMinutes, effortHours } = input.settings ?? {};
  // Blocks are at most BLOCK_MINUTES long, so a larger minimum could never be met.
  if (
    [minBlockMinutes, effortHours].some((value) => value !== undefined && !isPositive(value)) ||
    (minBlockMinutes !== undefined && minBlockMinutes > BLOCK_MINUTES)
  ) {
    throw new RangeError("Invalid planner settings");
  }
  if (
    input.goals.some(
      (goal) =>
        !isValidDate(goal.targetDate) ||
        !Number.isFinite(goal.progress) ||
        goal.progress < 0 ||
        goal.progress > 100,
    )
  ) {
    throw new RangeError("Invalid goal");
  }
}

/**
 * Drafts time blocks for the goals in the free time of the window. Pure: no I/O, no clock.
 * Throws a RangeError on malformed input instead of planning from it.
 */
export function planBlocks(input: PlannerInput): PlanResult {
  assertValidInput(input);
  const taken = merge([...input.busy, ...input.pending]);
  const from = new Date(Math.max(input.now.getTime(), input.window.start.getTime()));
  const format = formatterFor(input.timeZone);
  const free = workingRanges(
    { start: from, end: input.window.end },
    input.workingHours ?? DEFAULT_WORKING_HOURS,
    format,
  ).flatMap((day) => subtract(day, taken).map((slot) => ({ ...slot, day: day.day })));
  const minBlock = (input.settings?.minBlockMinutes ?? DEFAULT_MIN_BLOCK_MINUTES) * MINUTE;
  const effort = (input.settings?.effortHours ?? DEFAULT_EFFORT_HOURS) * 60 * MINUTE;
  const blocks: PlannedBlock[] = [];
  const unplaced: PlanResult["unplaced"] = [];

  for (const goal of byUrgency(input.goals)) {
    if (goal.status === "done" || goal.progress >= 100) continue;
    // Whole minutes of work left; less than one minimum block counts as nothing left to plan.
    // Multiply before dividing so float rounding can't drop a minute.
    let need = Math.floor(((100 - goal.progress) * effort) / 100 / MINUTE) * MINUTE;
    if (need < minBlock) continue;

    const usedDays = new Set<string>();
    let placed = 0;
    while (need >= minBlock) {
      // At most one block per goal per day. A slot that straddles the target date is cut at it;
      // what is left must still fit a block.
      const slot = free.find(
        (candidate) =>
          !usedDays.has(candidate.day) &&
          Math.min(candidate.end.getTime(), goal.targetDate.getTime()) -
            candidate.start.getTime() >=
            minBlock,
      );
      if (!slot) break;
      const start = slot.start.getTime();
      const freeLength = Math.min(slot.end.getTime(), goal.targetDate.getTime()) - start;
      const end = Math.min(
        start + BLOCK_MINUTES * MINUTE,
        start + need,
        slot.end.getTime(),
        goal.targetDate.getTime(),
      );
      blocks.push({
        goalId: goal.id,
        start: new Date(start),
        end: new Date(end),
        reason: reasonFor(freeLength, goal, input.now, format),
      });
      slot.start = new Date(end);
      usedDays.add(slot.day);
      need -= end - start;
      placed++;
    }
    if (placed === 0) unplaced.push({ goalId: goal.id, reason: "no_free_time" });
  }

  return { blocks, unplaced };
}

export const deterministicPlanner: Planner = {
  plan: async (input) => planBlocks(input),
};
