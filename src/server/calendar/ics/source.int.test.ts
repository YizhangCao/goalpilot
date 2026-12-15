import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { TimeRange } from "@/lib/approval/queue";
import { db } from "@/server/db";
import { list } from "@/server/services/audit";
import {
  getCalendarSourceChoice,
  setCalendarSourceChoice,
} from "@/server/services/calendar-settings";
import { CalendarReconnectError } from "../source";
import { calendarSourceOptions, readCalendarBusy } from "../sources";
import { createIcsSource } from "./source";

const ALICE = "owner-alice";
const BOB = "owner-bob";
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-14T08:00:00-08:00");
/** What an import at NOW covers: the next 31 days. */
const COVERED: TimeRange = { start: NOW, end: new Date(NOW.getTime() + 31 * DAY_MS) };
const WEEK: TimeRange = { start: NOW, end: new Date("2026-12-21T08:00:00-08:00") };

function range(start: string, end: string): TimeRange {
  return { start: new Date(start), end: new Date(end) };
}

const ALICE_MONDAY = range("2026-12-15T09:00:00-08:00", "2026-12-15T09:30:00-08:00");
const ALICE_TUESDAY = range("2026-12-16T10:00:00-08:00", "2026-12-16T11:00:00-08:00");
const BOB_MONDAY = range("2026-12-15T13:00:00-08:00", "2026-12-15T14:00:00-08:00");

/** Stores an import for the owner directly, the way the import service will. */
async function imported(owner: string, intervals: TimeRange[], covered = COVERED) {
  await db.icsImport.create({
    data: {
      ownerId: owner,
      importedAt: covered.start,
      rangeStart: covered.start,
      rangeEnd: covered.end,
      intervals: { create: intervals },
    },
  });
}

beforeEach(async () => {
  // Deleting an import deletes its busy times too.
  await db.icsImport.deleteMany();
  await db.calendarSetting.deleteMany();
  await db.auditEvent.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("createIcsSource: the owner's imported busy times as a CalendarSource", () => {
  it("has the source ID ics", () => {
    expect(createIcsSource().id).toBe("ics");
  });

  it("returns the owner's busy times that overlap the range, soonest first, as start and end only", async () => {
    const straddling = range("2026-12-14T07:00:00-08:00", "2026-12-14T09:00:00-08:00");
    const after = range("2026-12-22T09:00:00-08:00", "2026-12-22T10:00:00-08:00");
    await imported(ALICE, [ALICE_TUESDAY, after, ALICE_MONDAY, straddling]);

    expect(await createIcsSource().getBusy(ALICE, WEEK)).toEqual([
      straddling,
      ALICE_MONDAY,
      ALICE_TUESDAY,
    ]);
  });

  it("never returns another user's busy times", async () => {
    await imported(ALICE, [ALICE_MONDAY, ALICE_TUESDAY]);
    await imported(BOB, [BOB_MONDAY]);

    expect(await createIcsSource().getBusy(BOB, WEEK)).toEqual([BOB_MONDAY]);
    expect(await createIcsSource().getBusy(ALICE, WEEK)).toEqual([ALICE_MONDAY, ALICE_TUESDAY]);
  });

  it("asks to reconnect when the owner has imported nothing, even if another user has", async () => {
    await imported(ALICE, [ALICE_MONDAY]);

    await expect(createIcsSource().getBusy(BOB, WEEK)).rejects.toThrow(CalendarReconnectError);
  });

  it.each([
    ["starts before the import", { start: new Date(NOW.getTime() - 1), end: WEEK.end }],
    ["ends after the import's range", { start: NOW, end: new Date(COVERED.end.getTime() + 1) }],
  ])(
    "asks to reconnect when the range %s, instead of reading the rest as free",
    async (_, requested) => {
      await imported(ALICE, [ALICE_MONDAY]);

      await expect(createIcsSource().getBusy(ALICE, requested)).rejects.toThrow(
        CalendarReconnectError,
      );
    },
  );

  it("reads a range that is exactly the import's range", async () => {
    await imported(ALICE, [ALICE_MONDAY]);

    expect(await createIcsSource().getBusy(ALICE, COVERED)).toEqual([ALICE_MONDAY]);
  });
});

describe("the uploaded calendar as a source the user can choose, always read through the audit log", () => {
  it("is offered on the settings page as Uploaded calendar (.ics)", () => {
    expect(calendarSourceOptions()).toContainEqual({
      id: "ics",
      label: "Uploaded calendar (.ics)",
    });
  });

  it("can be saved as the owner's calendar source", async () => {
    await setCalendarSourceChoice(ALICE, { source: "ics" });

    expect(await getCalendarSourceChoice(ALICE)).toBe("ics");
  });

  it("reads through readCalendarBusy, which appends a read audit row with source ics", async () => {
    await imported(ALICE, [ALICE_MONDAY]);

    expect(await readCalendarBusy("ics", ALICE, WEEK, NOW)).toEqual([ALICE_MONDAY]);
    const reads = await list(ALICE, { type: "read" });
    expect(reads.map((read) => read.summary)).toEqual([
      { source: "ics", range: { start: WEEK.start.toISOString(), end: WEEK.end.toISOString() } },
    ]);
  });
});
