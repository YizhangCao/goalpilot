import "server-only";
import { z } from "zod";
import type { SuggestionStatus } from "@/lib/approval/queue";
import { db } from "@/server/db";

// Every function takes the owner explicitly and scopes its query by it.
const ownerIdSchema = z.string().min(1);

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

/** The owner's approval queue: pending suggestions, soonest first. */
export async function listQueue(ownerId: string): Promise<{ pending: QueueItem[] }> {
  const owner = ownerIdSchema.parse(ownerId);
  const rows = await db.suggestion.findMany({
    where: { ownerId: owner, status: "pending" },
    orderBy: [{ start: "asc" }, { id: "asc" }],
    include: { goal: { select: { title: true } } },
  });
  return {
    pending: rows.map((row) => ({
      id: row.id,
      goalTitle: row.goal.title,
      start: row.start,
      end: row.end,
      reason: row.reason,
      status: row.status,
      decidedAt: null,
    })),
  };
}
