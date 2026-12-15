import "server-only";
import { z } from "zod";
import { overlapsBusy, type TimeRange } from "@/lib/approval/queue";
import { deterministicPlanner, type PlannedBlock, type Planner } from "@/lib/planner/planner";
import { plannedBlockSchema, checkSuggestionAgainstGoals } from "@/lib/schemas/suggestion";
import { DEMO_TIME_ZONE } from "@/server/calendar/demo";
import { CalendarReconnectError } from "@/server/calendar/source";
import { readCalendarBusy } from "@/server/calendar/sources";
import { db } from "@/server/db";
import { append } from "@/server/services/audit";
import { getCalendarSourceChoice } from "@/server/services/calendar-settings";
import { listGoals } from "@/server/services/goals";

/** How far ahead "Plan my week" plans. */
export const PLANNING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const SAVE_TIMEOUT_MS = 20_000;

/** Until users have a time zone setting, plan in the demo calendar's zone. */
const PLANNING_TIME_ZONE = DEMO_TIME_ZONE;

const ownerIdSchema = z.string().min(1);

/** A goal the planner found no free time for before its target date. */
export interface NoFreeTimeGoal {
  goalId: string;
  title: string;
  targetDate: Date;
}

export type PlanWeekResult =
  | { status: "planned"; saved: number; noFreeTime: NoFreeTimeGoal[] }
  | { status: "not_connected" }
  | { status: "error" };

type DropReason = "invalid_block" | "unknown_goal" | "after_target_date" | "overlaps";

function toIso(date: Date): string | null {
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Plans the owner's next 7 days: reads busy times from their chosen calendar
 * source (the read is audited), runs the planner, re-checks every block and
 * saves the ones that pass as pending suggestions. The planner only drafts:
 * its output is untrusted until it passes these checks.
 */
export async function planWeek(
  ownerId: string,
  now: Date,
  planner: Planner = deterministicPlanner,
): Promise<PlanWeekResult> {
  const owner = ownerIdSchema.parse(ownerId);
  const source = await getCalendarSourceChoice(owner);
  // No calendar chosen: plan nothing rather than plan from no busy times.
  if (!source) return { status: "not_connected" };

  const window: TimeRange = { start: now, end: new Date(now.getTime() + PLANNING_DAYS * DAY_MS) };
  const goals = await listGoals(owner);
  let busy: TimeRange[];
  try {
    busy = await readCalendarBusy(source, owner, window, now);
  } catch (error) {
    // The source has no current busy times for the week (an uploaded calendar
    // with nothing imported, or an import that ends too soon): ask the user to
    // reconnect rather than plan from missing data (US-2).
    if (error instanceof CalendarReconnectError) return { status: "not_connected" };
    throw error;
  }
  // Pending and approved suggestions both hold their slot, so neither is
  // suggested again (#71).
  const queuedRows = await db.suggestion.findMany({
    where: {
      ownerId: owner,
      status: { in: ["pending", "approved"] },
      end: { gt: window.start },
      start: { lt: window.end },
    },
    select: { goalId: true, start: true, end: true, status: true },
  });
  const pending: TimeRange[] = queuedRows.map(({ start, end }) => ({ start, end }));
  // A goal already waiting in the queue isn't planned again: its need comes
  // from progress alone, so a second run would queue its effort twice (#71).
  const queuedGoalIds = new Set(
    queuedRows.filter((row) => row.status === "pending").map((row) => row.goalId),
  );
  const goalsToPlan = goals.filter((goal) => !queuedGoalIds.has(goal.id));

  let blocks: PlannedBlock[];
  let unplaced: { goalId: string }[];
  try {
    ({ blocks, unplaced } = await planner.plan({
      now,
      window,
      timeZone: PLANNING_TIME_ZONE,
      busy,
      pending,
      goals: goalsToPlan.map((goal) => ({
        id: goal.id,
        targetDate: goal.targetDate,
        progress: goal.progress,
        status: goal.status,
      })),
    }));
  } catch (error) {
    if (error instanceof RangeError) return { status: "error" };
    throw error;
  }

  const taken: TimeRange[] = [...busy, ...pending];
  const accepted: PlannedBlock[] = [];
  const drop = (reason: DropReason) => console.warn("planner: dropped a block", { reason });

  for (const block of blocks) {
    const start = toIso(block.start);
    const end = toIso(block.end);
    const parsed = plannedBlockSchema.safeParse({ ...block, start, end });
    if (!parsed.success) {
      drop("invalid_block");
      continue;
    }
    const checked = checkSuggestionAgainstGoals(parsed.data, goals);
    if (!checked.success) {
      drop(checked.error);
      continue;
    }
    if (overlapsBusy(checked.data, taken)) {
      drop("overlaps");
      continue;
    }
    taken.push(checked.data);
    accepted.push(checked.data);
  }

  // One transaction: every suggestion commits with its audit row, or none do.
  // A week can hold dozens of blocks at two round trips each, so allow more
  // than Prisma's 5-second default.
  await db.$transaction(
    async (tx) => {
      for (const block of accepted) {
        // ownerId last, so no field of the block can ever override it.
        const suggestion = await tx.suggestion.create({ data: { ...block, ownerId: owner } });
        await append(tx, owner, {
          type: "suggestion",
          summary: {
            suggestionId: suggestion.id,
            goalId: suggestion.goalId,
            range: { start: suggestion.start.toISOString(), end: suggestion.end.toISOString() },
          },
        });
      }
    },
    { timeout: SAVE_TIMEOUT_MS },
  );
  // Only the owner's own goals are listed, by the title and date stored for them.
  const noFreeTime = unplaced.flatMap(({ goalId }) => {
    const goal = goals.find((candidate) => candidate.id === goalId);
    return goal ? [{ goalId: goal.id, title: goal.title, targetDate: goal.targetDate }] : [];
  });
  return { status: "planned", saved: accepted.length, noFreeTime };
}
