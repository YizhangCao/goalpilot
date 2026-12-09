import { z } from "zod";

export const auditEventTypeSchema = z.enum(["read", "suggestion", "decision", "write"]);

export type AuditEventType = z.infer<typeof auditEventTypeSchema>;

/** An audit entry as a caller hands it to `append`. */
export const auditEntrySchema = z.object({
  type: auditEventTypeSchema,
  summary: z.record(z.string(), z.json()),
});

export type AuditEntry = z.infer<typeof auditEntrySchema>;
