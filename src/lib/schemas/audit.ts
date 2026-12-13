import { z } from "zod";

export const auditEventTypeSchema = z.enum(["read", "suggestion", "decision", "write"]);

export type AuditEventType = z.infer<typeof auditEventTypeSchema>;

// Summaries hold only a source, time ranges and IDs, never calendar text such as
// event titles or descriptions. Every object is strict, so an extra key is
// rejected instead of being stored, and no field accepts free text.
const isoTime = z.iso.datetime({ offset: true });

const rangeSchema = z
  .strictObject({ start: isoTime, end: isoTime })
  .refine((range) => Date.parse(range.start) < Date.parse(range.end), {
    message: "start must be before end",
    path: ["end"],
  });

// Google Calendar event IDs: letters, digits, "_" and "-" only.
const calendarEventIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,1024}$/);

/** An audit entry as a caller hands it to `append`: one strict summary per type. */
export const auditEntrySchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("read"),
    // Calendar sources the app can read: keep in step with CALENDAR_SOURCE_IDS
    // in src/server/calendar/source.ts (plus Google Calendar, #33).
    summary: z.strictObject({
      source: z.enum(["google_calendar", "demo", "ics"]),
      // How many busy times an import read in the range (ICS uploads, #28).
      events: z.number().int().min(0).optional(),
      range: rangeSchema,
    }),
  }),
  z.strictObject({
    type: z.literal("suggestion"),
    summary: z.strictObject({ suggestionId: z.cuid(), goalId: z.cuid(), range: rangeSchema }),
  }),
  z.strictObject({
    type: z.literal("decision"),
    summary: z.strictObject({
      suggestionId: z.cuid(),
      decision: z.enum(["approved", "rejected", "conflict"]),
    }),
  }),
  z.strictObject({
    type: z.literal("write"),
    summary: z.strictObject({ suggestionId: z.cuid(), calendarEventId: calendarEventIdSchema }),
  }),
]);

export type AuditEntry = z.infer<typeof auditEntrySchema>;
