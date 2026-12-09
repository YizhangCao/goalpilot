import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";

const ALICE = "owner-alice";

beforeEach(async () => {
  await db.auditEvent.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("AuditEvent model", () => {
  it("stores owner, type, summary and createdAt", async () => {
    const before = new Date();
    const row = await db.auditEvent.create({
      data: {
        ownerId: ALICE,
        type: "read",
        summary: {
          source: "google_calendar",
          range: { start: "2026-12-09T00:00:00.000Z", end: "2026-12-16T00:00:00.000Z" },
        },
      },
    });

    expect(row).toMatchObject({
      ownerId: ALICE,
      type: "read",
      summary: {
        source: "google_calendar",
        range: { start: "2026-12-09T00:00:00.000Z", end: "2026-12-16T00:00:00.000Z" },
      },
    });
    expect(row.id).toEqual(expect.any(String));
    expect(row.createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
  });

  it("rejects a type outside read, suggestion, decision and write", async () => {
    await expect(
      db.auditEvent.create({
        data: { ownerId: ALICE, type: "update" as never, summary: {} },
      }),
    ).rejects.toThrow();
    expect(await db.auditEvent.count()).toBe(0);
  });
});
