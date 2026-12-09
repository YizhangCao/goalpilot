import "server-only";
import { z } from "zod";
import type { AuditEvent } from "@/generated/prisma/client";
import { auditEntrySchema } from "@/lib/schemas/audit";
import { db } from "@/server/db";

export type { AuditEvent };

// Append-only: this module is the only code that touches AuditEvent, and it
// only creates and reads rows. There is deliberately no update or delete.
const ownerIdSchema = z.string().min(1);

export async function append(ownerId: string, input: unknown): Promise<AuditEvent> {
  const owner = ownerIdSchema.parse(ownerId);
  const entry = auditEntrySchema.parse(input);
  return db.auditEvent.create({ data: { ownerId: owner, ...entry } });
}

export async function list(ownerId: string): Promise<AuditEvent[]> {
  const owner = ownerIdSchema.parse(ownerId);
  return db.auditEvent.findMany({ where: { ownerId: owner } });
}
