import "server-only";
import { z } from "zod";
import type { TimeRange } from "@/lib/approval/queue";
import { timeRangeSchema } from "@/lib/schemas/time-range";

/** Every calendar source the app knows. Add an ID here and in `sources.ts` for a new source. */
export const CALENDAR_SOURCE_IDS = ["demo"] as const;
export type CalendarSourceId = (typeof CALENDAR_SOURCE_IDS)[number];

/**
 * Where busy times come from. A source returns only time ranges, never event
 * text. Its output is untrusted: callers go through `readBusy`, never `getBusy`.
 */
export interface CalendarSource {
  readonly id: CalendarSourceId;
  getBusy(owner: string, range: TimeRange): Promise<TimeRange[]>;
}

/**
 * Records one calendar read in the audit log: the source and the requested
 * range, never the busy times or any event text. Production code passes
 * `recordReadInAuditLog` from `./audit-read`.
 */
export type RecordRead = (
  owner: string,
  read: { source: CalendarSourceId; range: TimeRange },
) => Promise<void>;

/** Longest range one read may ask for, the same bound as the planner's window. */
export const MAX_READ_DAYS = 31;
const MAX_READ_MS = MAX_READ_DAYS * 24 * 60 * 60 * 1000;

const ownerSchema = z.string().min(1);
const requestedRangeSchema = timeRangeSchema.refine(
  (range) => range.end.getTime() - range.start.getTime() <= MAX_READ_MS,
  { message: `range must be at most ${MAX_READ_DAYS} days` },
);
const busySchema = z.array(timeRangeSchema);

/**
 * Reads the owner's busy ranges from a source. The request is checked first,
 * then the read is recorded, then the source is called, and every returned
 * range is parsed with zod. If recording fails, the source is never called.
 */
export async function readBusy(
  source: CalendarSource,
  owner: string,
  range: TimeRange,
  recordRead: RecordRead,
): Promise<TimeRange[]> {
  const ownerId = ownerSchema.parse(owner);
  const requested = requestedRangeSchema.parse(range);
  await recordRead(ownerId, { source: source.id, range: requested });
  const raw: unknown = await source.getBusy(ownerId, requested);
  return busySchema.parse(raw);
}
