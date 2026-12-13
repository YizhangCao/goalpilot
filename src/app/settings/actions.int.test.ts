import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { getCalendarSourceChoice } from "@/server/services/calendar-settings";
import { saveCalendarSource } from "./actions";

const ALICE = "owner-alice";
const BOB = "owner-bob";

const session = vi.hoisted(() => ({ owner: "owner-bob" }));
vi.mock("@/server/auth", () => ({ getCurrentOwnerId: async () => session.owner }));

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const IDLE = { status: "idle" } as const;

beforeEach(async () => {
  await db.calendarSetting.deleteMany();
  session.owner = BOB;
});

afterAll(async () => {
  await db.$disconnect();
});

describe("saveCalendarSource server action", () => {
  it("saves Demo calendar for the session owner", async () => {
    expect(await saveCalendarSource(IDLE, form({ source: "demo" }))).toEqual({
      status: "saved",
      source: "demo",
    });
    expect(await getCalendarSourceChoice(BOB)).toBe("demo");
  });

  it("saves Not connected for the session owner", async () => {
    await saveCalendarSource(IDLE, form({ source: "demo" }));
    expect(await saveCalendarSource(IDLE, form({ source: "none" }))).toEqual({
      status: "saved",
      source: "none",
    });
    expect(await getCalendarSourceChoice(BOB)).toBeNull();
  });

  it("takes the owner from the session, never from the form", async () => {
    session.owner = ALICE;
    await saveCalendarSource(IDLE, form({ source: "demo" }));

    session.owner = BOB;
    await saveCalendarSource(IDLE, form({ source: "none", ownerId: ALICE, owner: ALICE }));

    expect(await getCalendarSourceChoice(ALICE)).toBe("demo");
    expect(await db.calendarSetting.count()).toBe(1);
  });

  it("returns an error and saves nothing for an unknown source", async () => {
    expect(await saveCalendarSource(IDLE, form({ source: "google" }))).toEqual({
      status: "error",
      message: "Choose a calendar source.",
    });
    expect(await db.calendarSetting.count()).toBe(0);
  });
});
