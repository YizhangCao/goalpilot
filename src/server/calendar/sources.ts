import "server-only";
import type { TimeRange } from "@/lib/approval/queue";
import { recordReadInAuditLog } from "./audit-read";
import { DEMO_TIME_ZONE, createDemoSource } from "./demo";
import { createIcsSource } from "./ics/source";
import { readBusy, type CalendarSource, type CalendarSourceId } from "./source";

interface SourceEntry {
  label: string;
  create(options: { now: Date }): CalendarSource;
}

/**
 * Every calendar source the user can choose. To add one (ICS in #28, Google in
 * #33), add its ID to CALENDAR_SOURCE_IDS and to the CalendarSourceKind enum
 * in prisma/schema.prisma, then add an entry here. Not exported: a raw source
 * could be read without an audit row, so code outside this module reads
 * through `readCalendarBusy`.
 */
const CALENDAR_SOURCES: Record<CalendarSourceId, SourceEntry> = {
  demo: {
    label: "Demo calendar",
    create: ({ now }) => createDemoSource({ now, timeZone: DEMO_TIME_ZONE }),
  },
  ics: {
    label: "Uploaded calendar (.ics)",
    create: () => createIcsSource(),
  },
};

/** The choices the settings page offers, besides Not connected. */
export function calendarSourceOptions(): { id: CalendarSourceId; label: string }[] {
  return (Object.keys(CALENDAR_SOURCES) as CalendarSourceId[]).map((id) => ({
    id,
    label: CALENDAR_SOURCES[id].label,
  }));
}

/**
 * The production way to read a calendar: busy ranges from the owner's chosen
 * source, with the read always recorded in the audit log first.
 */
export function readCalendarBusy(
  sourceId: CalendarSourceId,
  owner: string,
  range: TimeRange,
  now: Date,
): Promise<TimeRange[]> {
  return readBusy(CALENDAR_SOURCES[sourceId].create({ now }), owner, range, recordReadInAuditLog);
}
