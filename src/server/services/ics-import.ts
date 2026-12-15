import "server-only";
import { z } from "zod";
import type { TimeRange } from "@/lib/approval/queue";
import { timeRangeSchema } from "@/lib/schemas/time-range";
import { DEMO_TIME_ZONE } from "@/server/calendar/demo";
import { MAX_ICS_INTERVALS, parseIcsBusy } from "@/server/calendar/ics/parse";
import { checkIcsUpload } from "@/server/calendar/ics/upload";
import { MAX_READ_DAYS } from "@/server/calendar/source";
import { db } from "@/server/db";
import { append } from "@/server/services/audit";

// Every function takes the owner explicitly and scopes its query by it.
const ownerIdSchema = z.string().min(1);

/** The parser's output, checked again before it is saved. */
const busyRangesSchema = z.array(timeRangeSchema).max(MAX_ICS_INTERVALS);

/**
 * All-day and floating times in a file are read in this zone. Until users
 * have a time zone setting, it is the zone the planner plans in.
 */
const IMPORT_TIME_ZONE = DEMO_TIME_ZONE;
const DAY_MS = 24 * 60 * 60 * 1000;

/** An uploaded file: a browser `File`, or anything with the same three members. */
export interface IcsFile {
  name: string;
  size: number;
  text(): Promise<string>;
}

/** The owner's latest import: when it ran, the range it covers and how many busy times it read. */
export interface IcsImportSummary {
  importedAt: Date;
  range: TimeRange;
  events: number;
}

/**
 * Imports the owner's .ics file: its busy times in the 31 days from `now`
 * (the longest range one calendar read may ask for) replace the owner's
 * previous import, the uploaded calendar becomes their source, and a `read`
 * audit row records the source, count and range, all in one transaction.
 * Only start and end times are stored. A rejected file throws
 * `IcsImportError` and changes nothing.
 */
export async function importIcsCalendar(
  ownerId: string,
  file: IcsFile,
  now: Date,
): Promise<IcsImportSummary> {
  const owner = ownerIdSchema.parse(ownerId);
  // Name and size first, so a rejected file is never read.
  checkIcsUpload(file);
  const range: TimeRange = { start: now, end: new Date(now.getTime() + MAX_READ_DAYS * DAY_MS) };
  const busy = busyRangesSchema.parse(
    parseIcsBusy(await file.text(), {
      from: range.start,
      to: range.end,
      timeZone: IMPORT_TIME_ZONE,
    }),
  );

  await db.$transaction(async (tx) => {
    // Deleting the previous import deletes its busy times too.
    await tx.icsImport.deleteMany({ where: { ownerId: owner } });
    await tx.icsImport.create({
      data: {
        ownerId: owner,
        importedAt: now,
        rangeStart: range.start,
        rangeEnd: range.end,
        intervals: { createMany: { data: busy.map(({ start, end }) => ({ start, end })) } },
      },
    });
    await tx.calendarSetting.upsert({
      where: { ownerId: owner },
      create: { ownerId: owner, source: "ics" },
      update: { source: "ics" },
    });
    await append(tx, owner, {
      type: "read",
      summary: {
        source: "ics",
        events: busy.length,
        range: { start: range.start.toISOString(), end: range.end.toISOString() },
      },
    });
  });
  return { importedAt: now, range, events: busy.length };
}

/** The owner's latest import, or null when they have imported nothing. */
export async function getIcsImport(ownerId: string): Promise<IcsImportSummary | null> {
  const owner = ownerIdSchema.parse(ownerId);
  const imported = await db.icsImport.findUnique({
    where: { ownerId: owner },
    include: { _count: { select: { intervals: true } } },
  });
  if (!imported) return null;
  return {
    importedAt: imported.importedAt,
    range: { start: imported.rangeStart, end: imported.rangeEnd },
    events: imported._count.intervals,
  };
}
