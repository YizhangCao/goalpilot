import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { IcsImportError } from "@/server/calendar/ics/errors";
import { MAX_ICS_INTERVALS, parseIcsBusy } from "@/server/calendar/ics/parse";
import { MAX_ICS_BYTES } from "@/server/calendar/ics/upload";
import { db } from "@/server/db";
import { list } from "@/server/services/audit";
import {
  getCalendarSourceChoice,
  setCalendarSourceChoice,
} from "@/server/services/calendar-settings";
import { getIcsImport, importIcsCalendar } from "./ics-import";

// parseIcsBusy runs for real unless a test replaces its result.
vi.mock("@/server/calendar/ics/parse", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/calendar/ics/parse")>();
  return { ...actual, parseIcsBusy: vi.fn(actual.parseIcsBusy) };
});

const ALICE = "owner-alice";
const BOB = "owner-bob";
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-14T08:00:00-08:00");
const LATER = new Date("2026-12-15T08:00:00-08:00");
/** An import covers the 31 days from when it runs, the longest range one calendar read may ask for. */
const COVERS_UNTIL = new Date(NOW.getTime() + 31 * DAY_MS);

// Event text that must never be stored anywhere.
const SECRETS = ["Interview with Acme", "Salary notes", "Acme HQ", "recruiter@example.com"];

function calendar(...events: string[]): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GoalPilot tests//EN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** One single event and one weekly event (3 times), all inside the 31 days. */
const ALICE_ICS = calendar(
  "BEGIN:VEVENT",
  "UID:single@test",
  "DTSTAMP:20261201T000000Z",
  "DTSTART:20261215T170000Z",
  "DTEND:20261215T180000Z",
  `SUMMARY:${SECRETS[0]}`,
  `DESCRIPTION:${SECRETS[1]}`,
  `LOCATION:${SECRETS[2]}`,
  `ATTENDEE:mailto:${SECRETS[3]}`,
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:weekly@test",
  "DTSTAMP:20261201T000000Z",
  "DTSTART:20261216T220000Z",
  "DTEND:20261216T230000Z",
  "RRULE:FREQ=WEEKLY;COUNT=3",
  "SUMMARY:Weekly standup",
  "END:VEVENT",
);

const ALICE_BUSY = [
  { start: new Date("2026-12-15T17:00:00Z"), end: new Date("2026-12-15T18:00:00Z") },
  { start: new Date("2026-12-16T22:00:00Z"), end: new Date("2026-12-16T23:00:00Z") },
  { start: new Date("2026-12-23T22:00:00Z"), end: new Date("2026-12-23T23:00:00Z") },
  { start: new Date("2026-12-30T22:00:00Z"), end: new Date("2026-12-30T23:00:00Z") },
];

const BOB_ICS = calendar(
  "BEGIN:VEVENT",
  "UID:bob@test",
  "DTSTAMP:20261201T000000Z",
  "DTSTART:20261217T170000Z",
  "DTEND:20261217T190000Z",
  "END:VEVENT",
);

function icsFile(text: string, name = "calendar.ics"): File {
  return new File([text], name, { type: "text/calendar" });
}

async function storedBusy(owner: string) {
  return db.icsBusyInterval.findMany({
    where: { ownerId: owner },
    orderBy: { start: "asc" },
    select: { start: true, end: true },
  });
}

/** Every row the import could have written, as JSON. */
async function everythingStored(): Promise<string> {
  const rows = await Promise.all([
    db.icsImport.findMany(),
    db.icsBusyInterval.findMany(),
    db.auditEvent.findMany(),
    db.calendarSetting.findMany(),
  ]);
  return JSON.stringify(rows);
}

beforeEach(async () => {
  await db.icsImport.deleteMany();
  await db.calendarSetting.deleteMany();
  await db.auditEvent.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("importIcsCalendar: busy times from an uploaded .ics file", () => {
  it("stores each event's busy time in the next 31 days, recurring events expanded", async () => {
    const result = await importIcsCalendar(ALICE, icsFile(ALICE_ICS), NOW);

    expect(result).toEqual({
      importedAt: NOW,
      range: { start: NOW, end: COVERS_UNTIL },
      events: 4,
    });
    expect(await storedBusy(ALICE)).toEqual(ALICE_BUSY);
  });

  it("stores only start and end times, never titles, descriptions, locations or attendees", async () => {
    await importIcsCalendar(ALICE, icsFile(ALICE_ICS), NOW);

    const [row] = await db.icsBusyInterval.findMany({ where: { ownerId: ALICE } });
    expect(Object.keys(row).sort()).toEqual(["end", "id", "ownerId", "start"]);
    const stored = await everythingStored();
    for (const secret of SECRETS) expect(stored).not.toContain(secret);
    expect(stored).not.toContain("Weekly standup");
  });

  // #28 criterion 4, decided Dec 13: a file isn't rejected for HTML in its
  // text fields, because that text is never stored or shown.
  it("imports a file whose text fields hold script or HTML, storing only its times", async () => {
    const html = calendar(
      "BEGIN:VEVENT",
      "UID:html@test",
      "DTSTAMP:20261201T000000Z",
      "DTSTART:20261215T170000Z",
      "DTEND:20261215T180000Z",
      "SUMMARY:<script>alert('calendar text')</script>",
      'DESCRIPTION:<b>Agenda</b><a href="javascript:alert(1)">link</a>',
      "X-ALT-DESC;FMTTYPE=text/html:<html><body><img src=x onerror=alert(1)></body></html>",
      "END:VEVENT",
    );

    expect((await importIcsCalendar(ALICE, icsFile(html), NOW)).events).toBe(1);
    expect(await storedBusy(ALICE)).toEqual([ALICE_BUSY[0]]);
    const stored = await everythingStored();
    for (const fragment of ["<script", "alert(", "<b>", "javascript:", "onerror", "<html>"]) {
      expect(stored).not.toContain(fragment);
    }
  });

  it("selects the uploaded calendar as the owner's calendar source", async () => {
    await setCalendarSourceChoice(ALICE, { source: "demo" });

    await importIcsCalendar(ALICE, icsFile(ALICE_ICS), NOW);

    expect(await getCalendarSourceChoice(ALICE)).toBe("ics");
  });

  it("replaces the owner's previous import", async () => {
    await importIcsCalendar(ALICE, icsFile(ALICE_ICS), NOW);

    await importIcsCalendar(ALICE, icsFile(BOB_ICS), LATER);

    expect(await storedBusy(ALICE)).toEqual([
      { start: new Date("2026-12-17T17:00:00Z"), end: new Date("2026-12-17T19:00:00Z") },
    ]);
    expect(await getIcsImport(ALICE)).toEqual({
      importedAt: LATER,
      range: { start: LATER, end: new Date(LATER.getTime() + 31 * DAY_MS) },
      events: 1,
    });
  });

  it("appends one read audit row with source ics, the number of events and the range, and no event text", async () => {
    await importIcsCalendar(ALICE, icsFile(ALICE_ICS), NOW);

    const reads = await list(ALICE, { type: "read" });
    expect(reads.map((read) => read.summary)).toEqual([
      {
        source: "ics",
        events: 4,
        range: { start: NOW.toISOString(), end: COVERS_UNTIL.toISOString() },
      },
    ]);
  });

  it("stores an import with no events in the range, so the planner reads those days as free", async () => {
    const result = await importIcsCalendar(ALICE, icsFile(calendar()), NOW);

    expect(result.events).toBe(0);
    expect(await getIcsImport(ALICE)).toEqual(result);
  });
});

describe("importIcsCalendar: a rejected file changes nothing", () => {
  it.each([
    ["not_ics", icsFile(ALICE_ICS, "calendar.txt")],
    ["empty", icsFile("")],
    ["too_large", icsFile("x".repeat(MAX_ICS_BYTES + 1))],
    ["malformed", icsFile("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n")],
  ])(
    "a %s file stores nothing, keeps the previous import and source, and appends no audit row",
    async (code, file) => {
      await importIcsCalendar(ALICE, icsFile(BOB_ICS), NOW);
      await setCalendarSourceChoice(ALICE, { source: "demo" });
      const before = await everythingStored();

      const result = importIcsCalendar(ALICE, file, LATER);

      await expect(result).rejects.toThrow(IcsImportError);
      await expect(result).rejects.toMatchObject({ code });
      expect(await everythingStored()).toBe(before);
    },
  );

  it("doesn't read a file whose name or size is rejected", async () => {
    const file = icsFile(ALICE_ICS, "calendar.html");
    const text = vi.spyOn(file, "text");

    await expect(importIcsCalendar(ALICE, file, NOW)).rejects.toThrow(IcsImportError);
    expect(text).not.toHaveBeenCalled();
  });

  const minutes = (count: number) => new Date(LATER.getTime() + count * 60 * 1000);
  it.each([
    ["a range that ends before it starts", [{ start: minutes(60), end: minutes(0) }]],
    ["a range with an invalid date", [{ start: new Date(Number.NaN), end: minutes(60) }]],
    [
      "more ranges than one import may hold",
      Array.from({ length: MAX_ICS_INTERVALS + 1 }, (_, index) => ({
        start: minutes(index * 2),
        end: minutes(index * 2 + 1),
      })),
    ],
  ])(
    "checks the parser's ranges with zod before saving: %s stores nothing",
    async (_case, ranges) => {
      await importIcsCalendar(ALICE, icsFile(BOB_ICS), NOW);
      await setCalendarSourceChoice(ALICE, { source: "demo" });
      const before = await everythingStored();
      vi.mocked(parseIcsBusy).mockReturnValueOnce(ranges);

      await expect(importIcsCalendar(ALICE, icsFile(ALICE_ICS), LATER)).rejects.toThrow(ZodError);
      expect(await everythingStored()).toBe(before);
    },
  );

  it("rejects an empty owner before reading anything", async () => {
    await expect(importIcsCalendar("", icsFile(ALICE_ICS), NOW)).rejects.toThrow();
    expect(await db.icsImport.count()).toBe(0);
  });
});

describe("importIcsCalendar: owner scoping", () => {
  it("one owner's import never changes another owner's import, source or audit log", async () => {
    await importIcsCalendar(BOB, icsFile(BOB_ICS), NOW);
    const bobImport = await getIcsImport(BOB);

    await importIcsCalendar(ALICE, icsFile(ALICE_ICS), LATER);

    expect(await getIcsImport(BOB)).toEqual(bobImport);
    expect(await storedBusy(BOB)).toEqual([
      { start: new Date("2026-12-17T17:00:00Z"), end: new Date("2026-12-17T19:00:00Z") },
    ]);
    expect(await getCalendarSourceChoice(BOB)).toBe("ics");
    expect(await list(BOB, { type: "read" })).toHaveLength(1);
  });

  it("getIcsImport is null for an owner who has imported nothing", async () => {
    await importIcsCalendar(ALICE, icsFile(ALICE_ICS), NOW);

    expect(await getIcsImport(BOB)).toBeNull();
  });
});
