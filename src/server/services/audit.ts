import "server-only";
import { z } from "zod";
import type { AuditEvent, Prisma } from "@/generated/prisma/client";
import { auditEntrySchema, auditEventTypeSchema, type AuditEventType } from "@/lib/schemas/audit";
import { db } from "@/server/db";

export type { AuditEvent };

// Append-only: this module is the only code that touches AuditEvent, and it
// only creates and reads rows. There is deliberately no update or delete.
const ownerIdSchema = z.string().min(1);

/**
 * Appends an audit row through the caller's client. Pass the transaction
 * client (`tx` inside `db.$transaction`) so the row commits or rolls back
 * together with the action it records. The input type checks callers at
 * compile time; the parse still rejects bad input at run time.
 */
export async function append(
  tx: Prisma.TransactionClient,
  ownerId: string,
  input: z.input<typeof auditEntrySchema>,
): Promise<AuditEvent> {
  const owner = ownerIdSchema.parse(ownerId);
  const entry = auditEntrySchema.parse(input);
  return tx.auditEvent.create({ data: { ownerId: owner, ...entry } });
}

const listOptionsSchema = z.object({ type: auditEventTypeSchema.optional() });

/** The owner's audit entries, newest first, optionally of one type. */
export async function list(
  ownerId: string,
  options: { type?: AuditEventType } = {},
): Promise<AuditEvent[]> {
  const owner = ownerIdSchema.parse(ownerId);
  const { type } = listOptionsSchema.parse(options);
  return db.auditEvent.findMany({
    where: { ownerId: owner, ...(type && { type }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}
