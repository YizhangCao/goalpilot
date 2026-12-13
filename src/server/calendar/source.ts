import "server-only";
import { z } from "zod";
import type { TimeRange } from "@/lib/approval/queue";
import { instantPairSchema, timeRangeSchema } from "@/lib/schemas/time-range";

/** Every calendar source the app knows. Add an ID here and in `sources.ts` for a new source. */
export const CALENDAR_SOURCE_IDS = ["demo", "ics"] as const;
export type CalendarSourceId = (typeof CALENDAR_SOURCE_IDS)[number];

/**
 * The source has no current busy times for the requested range: nothing was
 * imported, or the import doesn't cover the range (ICS, #28; an expired token
 * for Google, #33). Callers ask the user to reconnect and plan nothing, rather
 * than read the missing part as free (US-2).
 */
export class CalendarReconnectError extends Error {
  constructor() {
    super("The calendar needs to be reconnected");
    this.name = "CalendarReconnectError";
  }
}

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
/**
 * Most busy ranges one read may return. A busy calendar has a few dozen events
 * a week, so 2000 over at most 31 days leaves room while keeping an untrusted
 * source (ICS in #28, Google in #33) from flooding the planner.
 */
export const MAX_BUSY_RANGES = 2000;
const busySchema = z.array(timeRangeSchema).max(MAX_BUSY_RANGES);

/**
 * What a source may return: valid instants with start at or before end. An
 * empty range is a real event (RFC 5545 3.6.1: DTSTART with a time and no DTEND
 * ends when it starts), so it is dropped later, not rejected; a reversed range
 * is malformed and rejects the read.
 */
const sourceBusySchema = z
  .array(
    instantPairSchema.refine((range) => range.start <= range.end, {
      message: "start must not be after end",
      path: ["end"],
    }),
  )
  .max(MAX_BUSY_RANGES);

/** Clips each range to the request and drops the ones left empty. */
function clipToRequest(ranges: TimeRange[], requested: TimeRange): TimeRange[] {
  return ranges
    .map((range) => ({
      start: new Date(Math.max(range.start.getTime(), requested.start.getTime())),
      end: new Date(Math.min(range.end.getTime(), requested.end.getTime())),
    }))
    .filter((range) => range.start < range.end);
}

/**
 * Reads the owner's busy ranges from a source. The request is checked first,
 * then the read is recorded, then the source is called. Its result is parsed
 * with zod, clipped to the request with empty ranges dropped, and parsed again
 * as strict time ranges. If recording fails, the source is never called.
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
  const raw = sourceBusySchema.parse(await source.getBusy(ownerId, requested));
  return busySchema.parse(clipToRequest(raw, requested));
}
