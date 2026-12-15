import "server-only";
import { db } from "@/server/db";
import { CalendarReconnectError, type CalendarSource } from "../source";

/**
 * The owner's busy times from their latest .ics import, as start and end only.
 * A range the import doesn't fully cover throws `CalendarReconnectError`, so
 * time after the file's range is never read as free. Read it through
 * `readCalendarBusy`, which records the read in the audit log.
 */
export function createIcsSource(): CalendarSource {
  return {
    id: "ics",
    async getBusy(owner, range) {
      const imported = await db.icsImport.findUnique({ where: { ownerId: owner } });
      if (!imported || range.start < imported.rangeStart || range.end > imported.rangeEnd) {
        throw new CalendarReconnectError();
      }
      return db.icsBusyInterval.findMany({
        where: { ownerId: owner, start: { lt: range.end }, end: { gt: range.start } },
        orderBy: [{ start: "asc" }, { id: "asc" }],
        select: { start: true, end: true },
      });
    },
  };
}
