import "server-only";
import { db } from "@/server/db";
import { append } from "@/server/services/audit";
import type { RecordRead } from "./source";

/**
 * Appends a `read` audit row for one calendar read. It runs outside a
 * transaction: the read itself writes nothing, so there is no action to roll
 * back with it.
 */
export const recordReadInAuditLog: RecordRead = async (owner, { source, range }) => {
  await append(db, owner, {
    type: "read",
    summary: { source, range: { start: range.start.toISOString(), end: range.end.toISOString() } },
  });
};
