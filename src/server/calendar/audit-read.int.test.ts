import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { TimeRange } from "@/lib/approval/queue";
import { db } from "@/server/db";
import { list } from "@/server/services/audit";
import { recordReadInAuditLog } from "./audit-read";
import { DEMO_TIME_ZONE, createDemoSource } from "./demo";
import { readBusy } from "./source";

const ALICE = "owner-alice";
const BOB = "owner-bob";

// Thursday 2026-12-10, 08:00 PST, and the local week from that day.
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

describe("every getBusy call appends a read audit row with the source and range", () => {
  async function readDemoCalendar(owner: string) {
    const source = createDemoSource({ now: NOW, timeZone: DEMO_TIME_ZONE });
    return readBusy(source, owner, RANGE, recordReadInAuditLog);
  }

  it("reading the demo calendar appends one read audit row with source demo and the range", async () => {
    await readDemoCalendar(ALICE);

    const reads = await list(ALICE, { type: "read" });
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({ ownerId: ALICE, type: "read" });
    expect(reads[0].summary).toEqual({
      source: "demo",
      range: { start: RANGE.start.toISOString(), end: RANGE.end.toISOString() },
    });
  });

  it("another owner sees no read row", async () => {
    await readDemoCalendar(ALICE);

    expect(await list(BOB, { type: "read" })).toEqual([]);
  });
});
