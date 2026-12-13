import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UploadIcsState } from "@/components/ics-upload-form";
import { ICS_ERROR_MESSAGES, type IcsErrorCode } from "@/server/calendar/ics/errors";
import { MAX_ICS_BYTES } from "@/server/calendar/ics/upload";
import { db } from "@/server/db";
import { getIcsImport } from "@/server/services/ics-import";
import { uploadIcsCalendar } from "./actions";

const ALICE = "owner-alice";
const BOB = "owner-bob";
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-14T08:00:00-08:00");

const session = vi.hoisted(() => ({ owner: "owner-bob" as string | null }));
vi.mock("@/server/auth", () => ({
  getCurrentOwnerId: async () => {
    if (session.owner === null) throw new Error("UnauthorizedError");
    return session.owner;
  },
}));

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//GoalPilot tests//EN",
  "BEGIN:VEVENT",
  "UID:one@test",
  "DTSTAMP:20261201T000000Z",
  "DTSTART:20261215T170000Z",
  "DTEND:20261215T180000Z",
  "SUMMARY:Dentist",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");

function upload(file: File | string | null, extra: Record<string, string> = {}): FormData {
  const data = new FormData();
  if (file !== null) data.set("file", file);
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return data;
}

function icsFile(text: string, name = "calendar.ics"): File {
  return new File([text], name, { type: "text/calendar" });
}

const IDLE: UploadIcsState = { status: "idle" };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await db.icsImport.deleteMany();
  await db.calendarSetting.deleteMany();
  await db.auditEvent.deleteMany();
  session.owner = BOB;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("uploadIcsCalendar server action", () => {
  it("imports the session owner's file and says how many busy times it read and until when", async () => {
    expect(await uploadIcsCalendar(IDLE, upload(icsFile(ICS)))).toEqual({
      status: "imported",
      events: 1,
      coversUntil: new Date(NOW.getTime() + 31 * DAY_MS).toISOString(),
    });
    expect(await getIcsImport(BOB)).toMatchObject({ importedAt: NOW, events: 1 });
  });

  it("takes the owner from the session, never from the form", async () => {
    await uploadIcsCalendar(IDLE, upload(icsFile(ICS), { ownerId: ALICE, owner: ALICE }));

    expect(await getIcsImport(ALICE)).toBeNull();
    expect(await getIcsImport(BOB)).not.toBeNull();
  });

  it.each<[IcsErrorCode, File | string | null]>([
    ["not_ics", null],
    ["not_ics", "BEGIN:VCALENDAR"],
    ["not_ics", icsFile(ICS, "calendar.pdf")],
    ["empty", icsFile("")],
    ["too_large", icsFile("x".repeat(MAX_ICS_BYTES + 1))],
    ["malformed", icsFile("BEGIN:VCALENDAR\r\nEND:VEVENT\r\n")],
  ])("rejects a %s upload (%#) with its fixed message and stores nothing", async (code, file) => {
    expect(await uploadIcsCalendar(IDLE, upload(file))).toEqual({
      status: "error",
      message: ICS_ERROR_MESSAGES[code],
    });
    expect(await db.icsImport.count()).toBe(0);
    expect(await db.auditEvent.count()).toBe(0);
  });

  it("returns a generic message for any other failure, and logs only the error's class", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    session.owner = "";

    expect(await uploadIcsCalendar(IDLE, upload(icsFile(ICS)))).toEqual({
      status: "error",
      message: "The file couldn't be imported. Try again.",
    });
    expect(log).toHaveBeenCalledWith("uploadIcsCalendar failed", { error: "ZodError" });
  });

  it("fails for a signed-out request and stores nothing", async () => {
    session.owner = null;

    await expect(uploadIcsCalendar(IDLE, upload(icsFile(ICS)))).rejects.toThrow();
    expect(await db.icsImport.count()).toBe(0);
  });
});
