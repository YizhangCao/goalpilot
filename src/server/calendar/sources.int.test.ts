import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { TimeRange } from "@/lib/approval/queue";
import { db } from "@/server/db";
import { list } from "@/server/services/audit";
import * as sources from "./sources";
import { readCalendarBusy } from "./sources";

const ALICE = "owner-alice";
const NOW = new Date("2026-12-10T08:00:00-08:00");
const RANGE: TimeRange = {
  start: new Date("2026-12-10T00:00:00-08:00"),
  end: new Date("2026-12-17T00:00:00-08:00"),
};

beforeEach(async () => {
  await db.auditEvent.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("readCalendarBusy: the only production way to read a calendar, always audited", () => {
  it("reads the chosen source and appends one read audit row", async () => {
    const busy = await readCalendarBusy("demo", ALICE, RANGE, NOW);

    expect(busy.length).toBeGreaterThan(0);
    const reads = await list(ALICE, { type: "read" });
    expect(reads).toHaveLength(1);
    expect(reads[0].summary).toEqual({
      source: "demo",
      range: { start: RANGE.start.toISOString(), end: RANGE.end.toISOString() },
    });
  });

  it("does not hand out raw sources, which could be read without an audit row", () => {
    expect(Object.keys(sources)).not.toContain("CALENDAR_SOURCES");
  });
});
