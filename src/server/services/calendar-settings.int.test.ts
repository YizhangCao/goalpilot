import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { getCalendarSourceChoice, setCalendarSourceChoice } from "./calendar-settings";

const ALICE = "owner-alice";
const BOB = "owner-bob";

beforeEach(async () => {
  await db.calendarSetting.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("calendar source choice: saved per owner", () => {
  it("is not connected when nothing has been chosen", async () => {
    expect(await getCalendarSourceChoice(ALICE)).toBeNull();
  });

  it("saves Demo calendar as the owner's source", async () => {
    expect(await setCalendarSourceChoice(ALICE, { source: "demo" })).toBe("demo");
    expect(await getCalendarSourceChoice(ALICE)).toBe("demo");
    expect(await db.calendarSetting.findMany()).toEqual([
      expect.objectContaining({ ownerId: ALICE, source: "demo" }),
    ]);
  });

  it("saving the same choice twice keeps one row", async () => {
    await setCalendarSourceChoice(ALICE, { source: "demo" });
    await setCalendarSourceChoice(ALICE, { source: "demo" });
    expect(await db.calendarSetting.count()).toBe(1);
  });

  it("choosing none disconnects the owner's source", async () => {
    await setCalendarSourceChoice(ALICE, { source: "demo" });
    expect(await setCalendarSourceChoice(ALICE, { source: "none" })).toBeNull();
    expect(await getCalendarSourceChoice(ALICE)).toBeNull();
  });

  it.each([
    ["an unknown source", { source: "google" }],
    ["a missing source", {}],
    ["an ownerId in the input", { source: "demo", ownerId: BOB }],
  ])("rejects input with %s and saves nothing", async (_name, input) => {
    await expect(setCalendarSourceChoice(ALICE, input)).rejects.toThrow();
    expect(await db.calendarSetting.count()).toBe(0);
  });

  it("rejects an empty owner", async () => {
    await expect(setCalendarSourceChoice("", { source: "demo" })).rejects.toThrow();
    await expect(getCalendarSourceChoice("")).rejects.toThrow();
  });
});

describe("calendar source choice: owner scoping", () => {
  it("owner B can't read owner A's choice", async () => {
    await setCalendarSourceChoice(ALICE, { source: "demo" });
    expect(await getCalendarSourceChoice(BOB)).toBeNull();
  });

  it("owner B choosing or clearing a source doesn't change owner A's choice", async () => {
    await setCalendarSourceChoice(ALICE, { source: "demo" });

    await setCalendarSourceChoice(BOB, { source: "demo" });
    await setCalendarSourceChoice(BOB, { source: "none" });

    expect(await getCalendarSourceChoice(ALICE)).toBe("demo");
    expect(await getCalendarSourceChoice(BOB)).toBeNull();
  });
});
