import { z } from "zod";
import type { TimeRange } from "@/lib/approval/queue";

// A Date, or an ISO datetime with a UTC offset ("Z" or "+hh:mm"). No coercion:
// date-only strings, offset-less datetimes and numbers are rejected.
const instant = z
  .union([z.date(), z.iso.datetime({ offset: true })])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .pipe(z.date());

/**
 * A time range with start < end. Unknown keys (an event's title or description,
 * for example) are stripped, so the output is only `{ start, end }`.
 */
export const timeRangeSchema = z
  .object({ start: instant, end: instant })
  .refine((range) => range.start < range.end, {
    message: "start must be before end",
    path: ["end"],
  }) satisfies z.ZodType<TimeRange, unknown>;
