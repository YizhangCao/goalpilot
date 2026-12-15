import "server-only";
import ical, { type EventInstance, type ExpandRecurringEventOptions, type VEvent } from "node-ical";
import type { TimeRange } from "@/lib/approval/queue";
import { IcsImportError } from "./errors";
import { MAX_ICS_BYTES } from "./upload";

/**
 * Most busy ranges one import may hold. It matches `MAX_BUSY_RANGES` in the
 * calendar source (#23), so a read over the whole import window always fits.
 */
export const MAX_ICS_INTERVALS = 2000;

/**
 * Most events one file may hold, counting each instance moved with
 * RECURRENCE-ID. Checked before anything is expanded, so the number of
 * expansions is bounded however little each one keeps.
 */
export const MAX_ICS_EVENTS = 5000;

/**
 * Longest a parse may run, in milliseconds, checked between events. Expansion
 * runs synchronously on the server's event loop. A 1 MB file of ordinary
 * events parses in well under a tenth of this, and node-ical caps the work for
 * one event, so a file can't hold the loop much past the budget.
 */
export const MAX_ICS_PARSE_MS = 2000;

/** The span an import covers, and the zone for all-day events and floating times. */
export interface IcsWindow {
  from: Date;
  to: Date;
  timeZone: string;
}

export interface ParseIcsOptions {
  /** Milliseconds from any fixed point, for the time budget. Tests pass their own. */
  clock?: () => number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * node-ical finds instances by its own reading of each event, which for all-day
 * events and floating times uses the server's zone. Asking for a day more on
 * each side keeps events near the edges; they're clipped to the window after
 * they're moved into the user's zone.
 */
const EXPANSION_MARGIN_MS = 2 * DAY_MS;

/**
 * Turns an uploaded ICS file into busy ranges inside the window. Only start and
 * end times come out: titles, descriptions, locations and attendees are read
 * by the library and dropped here. A file that can't be read exactly is
 * rejected as a whole with an `IcsImportError`, rather than imported in part or
 * with guessed times. Throws `RangeError` for an unusable window. Apart from
 * reading the clock for its time budget, it has no side effects.
 */
export function parseIcsBusy(
  text: string,
  window: IcsWindow,
  { clock = () => performance.now() }: ParseIcsOptions = {},
): TimeRange[] {
  const started = clock();
  const zone = checkWindow(window);
  const body = checkText(text);
  const components = quietly(() => ical.sync.parseICS(body));
  const expansion = {
    from: new Date(window.from.getTime() - EXPANSION_MARGIN_MS),
    to: new Date(window.to.getTime() + EXPANSION_MARGIN_MS),
    expandOngoing: true,
  };

  const events = Object.values(components).filter(
    (component): component is VEvent => component?.type === "VEVENT",
  );
  // node-ical files each moved instance under two keys (its date and its
  // date-time), so count the instances, not the keys.
  const eventCount = events.reduce(
    (count, event) => count + 1 + new Set(Object.values(event.recurrences ?? {})).size,
    0,
  );
  if (eventCount > MAX_ICS_EVENTS) throw new IcsImportError("too_many_events");

  const busy: TimeRange[] = [];
  for (const event of events) {
    if (clock() - started > MAX_ICS_PARSE_MS) throw new IcsImportError("recurrence_too_large");
    checkEvent(event);
    if (event.status === "CANCELLED") continue;

    for (const instance of quietly(() => expand(event, expansion))) {
      // An instance moved with RECURRENCE-ID can itself be cancelled.
      if (instance.event.status === "CANCELLED") continue;
      const range = clip(toUserZone(instance, zone), window);
      if (!range) continue;
      busy.push(range);
      if (busy.length > MAX_ICS_INTERVALS) throw new IcsImportError("too_many_events");
    }
  }
  return busy.sort((a, b) => a.start.getTime() - b.start.getTime());
}

function checkWindow(window: IcsWindow): Intl.DateTimeFormat {
  const from = window.from.getTime();
  const to = window.to.getTime();
  if (Number.isNaN(from) || Number.isNaN(to) || from >= to) {
    throw new RangeError("The import window must start before it ends.");
  }
  // Throws RangeError for a zone Intl doesn't know.
  return zoneFormatter(window.timeZone);
}

/** The file's text without a byte order mark or surrounding blank lines, if it looks like a calendar. */
function checkText(text: string): string {
  if (Buffer.byteLength(text, "utf8") > MAX_ICS_BYTES) throw new IcsImportError("too_large");
  // trim() also removes a byte order mark (U+FEFF counts as white space).
  const body = text.trim();
  if (body === "") throw new IcsImportError("empty");
  if (!/^BEGIN:VCALENDAR\r?(\n|$)/i.test(body)) throw new IcsImportError("not_ics");
  if (!/(^|\n)END:VCALENDAR$/i.test(body)) throw new IcsImportError("malformed");
  return body;
}

/**
 * Runs node-ical with the console silenced. It writes a warning when it falls
 * back to a guess (an unreadable duration, rule or time zone), and those
 * warnings quote the file, which must not reach the server logs. A warning or
 * an exception rejects the file. Only "Ignoring older …", which means a newer
 * copy of the same event was kept, is expected. Safe because the calls are
 * synchronous: nothing else runs while the console is swapped.
 */
function quietly<T>(read: () => T): T {
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const saved = methods.map((method) => console[method]);
  let fellBack = false;
  for (const method of methods) {
    console[method] = (...args: unknown[]) => {
      if (!(typeof args[0] === "string" && args[0].startsWith("[node-ical] Ignoring older "))) {
        fellBack = true;
      }
    };
  }
  let result: T;
  try {
    result = read();
  } catch (error) {
    if (error instanceof IcsImportError) throw error;
    throw new IcsImportError("malformed");
  } finally {
    methods.forEach((method, index) => {
      console[method] = saved[index];
    });
  }
  if (fellBack) throw new IcsImportError("malformed");
  return result;
}

/**
 * The event's instances, with EXDATE and RECURRENCE-ID applied. node-ical stops
 * a rule after 10,000 recurrence periods in the range (`maxIterations`, left at
 * its default), so FREQ=SECONDLY or FREQ=MINUTELY over a month is refused
 * instead of producing millions of instances.
 */
function expand(event: VEvent, range: ExpandRecurringEventOptions): EventInstance[] {
  try {
    return ical.expandRecurringEvent(event, range);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Maximum iterations")) {
      throw new IcsImportError("recurrence_too_large");
    }
    throw error;
  }
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/** A start, an end (if any) not before it, and time zones Intl can resolve. */
function checkEvent(event: VEvent): void {
  if (!isValidDate(event.start)) throw new IcsImportError("malformed");
  if (event.end !== undefined) {
    if (!isValidDate(event.end) || event.end < event.start) throw new IcsImportError("malformed");
  }
  for (const date of [event.start, event.end]) {
    if (date?.tz !== undefined && !isKnownZone(date.tz)) {
      throw new IcsImportError("unknown_time_zone");
    }
  }
}

function isKnownZone(timeZone: string): boolean {
  try {
    zoneFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/**
 * An instance as an exact range. All-day events and floating times carry no
 * zone in the file, and node-ical reads them in the server's zone, so their
 * calendar fields are read back in that zone and placed in the user's.
 */
function toUserZone(instance: EventInstance, zone: Intl.DateTimeFormat): TimeRange {
  if (instance.isFullDay) {
    return { start: zonedMidnight(instance.start, zone), end: zonedMidnight(instance.end, zone) };
  }
  const floating = instance.event.start?.tz === undefined;
  if (floating) {
    return { start: zonedWallTime(instance.start, zone), end: zonedWallTime(instance.end, zone) };
  }
  return { start: new Date(instance.start.getTime()), end: new Date(instance.end.getTime()) };
}

/** The part of a range inside the window, or null if nothing (or no time) is left. */
function clip(range: TimeRange, window: IcsWindow): TimeRange | null {
  const start = Math.max(range.start.getTime(), window.from.getTime());
  const end = Math.min(range.end.getTime(), window.to.getTime());
  return start < end ? { start: new Date(start), end: new Date(end) } : null;
}

// Time zone arithmetic with Intl only, as in the planner (src/lib/planner/planner.ts).

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  });
}

/** The zone's offset from UTC at an instant, in milliseconds. */
function offsetAt(instant: number, zone: Intl.DateTimeFormat): number {
  const fields: Record<string, number> = {};
  for (const part of zone.formatToParts(instant)) {
    if (part.type !== "literal") fields[part.type] = Number(part.value);
  }
  const wholeSeconds = Math.floor(instant / 1000) * 1000;
  return (
    Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second) -
    wholeSeconds
  );
}

/** The instant of a wall-clock time in the zone. Checked twice so a DST change between guesses is caught. */
function wallTimeToInstant(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  zone: Intl.DateTimeFormat,
): Date {
  const asUtc = Date.UTC(year, monthIndex, day, hour, minute, second);
  const first = asUtc - offsetAt(asUtc, zone);
  return new Date(asUtc - offsetAt(first, zone));
}

/** The same server-local wall-clock time, in the user's zone. */
function zonedWallTime(local: Date, zone: Intl.DateTimeFormat): Date {
  return wallTimeToInstant(
    local.getFullYear(),
    local.getMonth(),
    local.getDate(),
    local.getHours(),
    local.getMinutes(),
    local.getSeconds(),
    zone,
  );
}

/** Midnight in the user's zone on the same calendar day as a server-local date. */
function zonedMidnight(local: Date, zone: Intl.DateTimeFormat): Date {
  return wallTimeToInstant(local.getFullYear(), local.getMonth(), local.getDate(), 0, 0, 0, zone);
}
