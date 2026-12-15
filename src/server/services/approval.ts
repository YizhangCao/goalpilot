import "server-only";
import { z } from "zod";
import {
  approve,
  InvalidTransitionError,
  markConflict,
  overlapsBusy,
  reject,
  type Suggestion as QueueSuggestion,
  type SuggestionStatus,
  type TimeRange,
  type TransitionContext,
} from "@/lib/approval/queue";
import type { Suggestion } from "@/generated/prisma/client";
import { CalendarReconnectError } from "@/server/calendar/source";
import { readCalendarBusy } from "@/server/calendar/sources";
import { db } from "@/server/db";
import { append } from "@/server/services/audit";
import { getCalendarSourceChoice } from "@/server/services/calendar-settings";

// Every function takes the owner explicitly and scopes its query by it.
const ownerIdSchema = z.string().min(1);
const suggestionIdSchema = z.cuid();

/**
 * The suggestion can't be decided: it doesn't exist, isn't the owner's, its
 * goal isn't the owner's, or it is no longer pending. One error for all of
 * them, so a caller can't tell another user's ID from a missing one.
 */
export class ApprovalError extends Error {
  constructor() {
    super("The suggestion can't be decided");
    this.name = "ApprovalError";
  }
}

/** The owner has no calendar source, so the slot can't be re-checked before approving. */
export class CalendarNotConnectedError extends Error {
  constructor() {
    super("No calendar source to check the slot against");
    this.name = "CalendarNotConnectedError";
  }
}

/** One suggestion as the approval queue shows it. */
export interface QueueItem {
  id: string;
  goalTitle: string;
  start: Date;
  end: Date;
  reason: string;
  status: SuggestionStatus;
  decidedAt: Date | null;
}

type RowWithGoal = Suggestion & { goal: { title: string } };

function toQueueItem(row: RowWithGoal): QueueItem {
  // The decision time is the time of the last transition the queue recorded.
  const last = storedTransitionsSchema.parse(row.transitions).at(-1);
  return {
    id: row.id,
    goalTitle: row.goal.title,
    start: row.start,
    end: row.end,
    reason: row.reason,
    status: row.status,
    decidedAt: row.status === "pending" ? null : (last?.at ?? row.updatedAt),
  };
}

/**
 * The owner's approval queue: pending suggestions soonest first, and decided
 * ones (approved, rejected, executed or conflicting) latest decision first.
 */
export async function listQueue(
  ownerId: string,
): Promise<{ pending: QueueItem[]; decided: QueueItem[] }> {
  const owner = ownerIdSchema.parse(ownerId);
  const include = { goal: { select: { title: true } } } as const;
  const [pending, decided] = await Promise.all([
    db.suggestion.findMany({
      where: { ownerId: owner, status: "pending" },
      orderBy: [{ start: "asc" }, { id: "asc" }],
      include,
    }),
    db.suggestion.findMany({
      where: { ownerId: owner, status: { not: "pending" } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      include,
    }),
  ]);
  return { pending: pending.map(toQueueItem), decided: decided.map(toQueueItem) };
}

const statusSchema = z.enum(["pending", "approved", "rejected", "executed", "conflict"]);
/** The statuses a decision in the queue can end in. */
const auditDecisionSchema = z.enum(["approved", "rejected", "conflict"]);
const storedTransitionsSchema = z.array(
  z.strictObject({
    from: statusSchema,
    to: statusSchema,
    actorId: z.string(),
    at: z.iso.datetime({ offset: true }).transform((at) => new Date(at)),
  }),
);

/**
 * The owner's suggestion, found by owner as well as ID, and only if its goal
 * is the owner's too (the database has no composite key for that yet, #25).
 */
async function loadOwned(owner: string, suggestionId: unknown): Promise<Suggestion> {
  const id = suggestionIdSchema.safeParse(suggestionId);
  if (!id.success) throw new ApprovalError();
  const row = await db.suggestion.findFirst({ where: { id: id.data, ownerId: owner } });
  if (!row) throw new ApprovalError();
  const goal = await db.goal.findFirst({
    where: { id: row.goalId, ownerId: owner },
    select: { id: true },
  });
  if (!goal) throw new ApprovalError();
  return row;
}

type Decide = (item: QueueSuggestion, context: TransitionContext) => QueueSuggestion;

/** Applies a queue transition and saves it only if the row is still pending. */
async function decide(owner: string, row: Suggestion, move: Decide, now: Date) {
  let next: QueueSuggestion;
  try {
    next = move(
      { ...row, transitions: storedTransitionsSchema.parse(row.transitions) },
      { actorId: owner, at: now },
    );
  } catch (error) {
    if (error instanceof InvalidTransitionError) throw new ApprovalError();
    throw error;
  }
  const decision = auditDecisionSchema.parse(next.status);
  // One transaction: the status change commits with its decision row, or neither does.
  await db.$transaction(async (tx) => {
    // The status condition makes a second, concurrent decision a no-op.
    const { count } = await tx.suggestion.updateMany({
      where: { id: row.id, ownerId: owner, status: "pending" },
      data: {
        status: next.status,
        transitions: next.transitions.map((t) => ({ ...t, at: t.at.toISOString() })),
      },
    });
    if (count === 0) throw new ApprovalError();
    await append(tx, owner, { type: "decision", summary: { suggestionId: row.id, decision } });
  });
  return next.status;
}

/**
 * Approves the owner's pending suggestion, after re-checking its slot against
 * the owner's calendar as it is now (an audited read). If the slot is no
 * longer free, the suggestion is marked `conflict` instead. With no calendar
 * source, or one with no current busy times for the slot, the slot can't be
 * checked, so nothing changes (fail closed).
 */
export async function approveSuggestion(
  ownerId: string,
  suggestionId: unknown,
  now: Date,
): Promise<{ status: "approved" | "conflict" }> {
  const owner = ownerIdSchema.parse(ownerId);
  const row = await loadOwned(owner, suggestionId);
  // A decided item fails here, before any calendar read.
  if (row.status !== "pending") throw new ApprovalError();
  const source = await getCalendarSourceChoice(owner);
  if (!source) throw new CalendarNotConnectedError();
  let busy: TimeRange[];
  try {
    busy = await readCalendarBusy(source, owner, { start: row.start, end: row.end }, now);
  } catch (error) {
    // The source has no current busy times for the slot (an uploaded calendar
    // with nothing imported, or an import that doesn't cover it): fail closed.
    if (error instanceof CalendarReconnectError) throw new CalendarNotConnectedError();
    throw error;
  }
  if (overlapsBusy(row, busy)) {
    await decide(owner, row, markConflict, now);
    return { status: "conflict" };
  }
  await decide(owner, row, approve, now);
  return { status: "approved" };
}

/** Rejects the owner's pending suggestion. */
export async function rejectSuggestion(
  ownerId: string,
  suggestionId: unknown,
  now: Date,
): Promise<{ status: "rejected" }> {
  const owner = ownerIdSchema.parse(ownerId);
  const row = await loadOwned(owner, suggestionId);
  await decide(owner, row, reject, now);
  return { status: "rejected" };
}
