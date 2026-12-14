import "server-only";
import type { TimeRange } from "@/lib/approval/queue";
import type { CalendarSource } from "./source";

/** Until users have a time zone setting, the demo week is laid out in this zone. */
export const DEMO_TIME_ZONE = "America/Los_Angeles";

interface LocalBlock {
  start: string; // "HH:MM", local
  end: string;
}

const CLASS: LocalBlock = { start: "10:00", end: "11:30" };

/** The sample week by day offset from the local date of `now`. It repeats every 7 days. */
const SAMPLE_WEEK: readonly (readonly LocalBlock[])[] = [
  [CLASS],
  [{ start: "14:00", end: "15:00" }], // meeting
  [CLASS, { start: "17:00", end: "21:00" }], // busy evening
  [{ start: "13:00", end: "13:30" }], // meeting
  [CLASS],
  [],
  [],
];

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;

interface LocalDate {
  year: number;
  month: number; // 1–12
  day: number;
}

function wallClock(formatter: Intl.DateTimeFormat, instant: number) {
  const fields: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") fields[part.type] = Number(part.value);
  }
  return fields;
}

/** Milliseconds the zone is ahead of UTC at `instant`. */
function zoneOffset(formatter: Intl.DateTimeFormat, instant: number): number {
  const f = wallClock(formatter, instant);
  const asUtc = Date.UTC(f.year, f.month - 1, f.day, f.hour % 24, f.minute, f.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant at which the zone's wall clock shows this local date and time. */
function localToInstant(formatter: Intl.DateTimeFormat, date: LocalDate, hhmm: string): number {
  const [hour, minute] = hhmm.split(":").map(Number);
  const wall = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  let instant = wall - zoneOffset(formatter, wall);
  // Re-check once: the offset can differ on the far side of a DST change.
  instant = wall - zoneOffset(formatter, instant);
  return instant;
}

/** The local date `days` after `date` (calendar arithmetic, no time zone). */
function addDays(date: LocalDate, days: number): LocalDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/**
 * A calendar source with built-in sample busy times: classes, meetings and a
 * busy evening, laid out by local date relative to `now`. It reads no clock
 * and no network, so the same `now` and zone always give the same result.
 */
export function createDemoSource(options: { now: Date; timeZone: string }): CalendarSource {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: options.timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const today = wallClock(formatter, options.now.getTime());
  const day0: LocalDate = { year: today.year, month: today.month, day: today.day };
  const day0Start = localToInstant(formatter, day0, "00:00");

  return {
    id: "demo",
    async getBusy(_owner, range) {
      const from = range.start.getTime();
      const to = range.end.getTime();
      if (!(to - from <= MAX_DAYS * DAY_MS)) throw new RangeError("range is too long");

      // One day of margin on each side covers DST and offset differences.
      const first = Math.floor((from - day0Start) / DAY_MS) - 1;
      const last = Math.ceil((to - day0Start) / DAY_MS) + 1;

      const busy: TimeRange[] = [];
      for (let offset = first; offset <= last; offset++) {
        const date = addDays(day0, offset);
        for (const block of SAMPLE_WEEK[((offset % 7) + 7) % 7]) {
          const start = Math.max(localToInstant(formatter, date, block.start), from);
          const end = Math.min(localToInstant(formatter, date, block.end), to);
          if (start < end) busy.push({ start: new Date(start), end: new Date(end) });
        }
      }
      return busy;
    },
  };
}
