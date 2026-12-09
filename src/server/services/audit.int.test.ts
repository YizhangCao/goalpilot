import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { append } from "./audit";

const ALICE = "owner-alice";

const READ_ENTRY = {
  type: "read",
  summary: {
    source: "google_calendar",
    range: { start: "2026-12-09T00:00:00.000Z", end: "2026-12-16T00:00:00.000Z" },
  },
} as const;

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

describe("append", () => {
  it("writes the row in the caller's transaction", async () => {
    const row = await db.$transaction(async (tx) => {
      const appended = await append(tx, ALICE, READ_ENTRY);
      // Visible inside the transaction before it commits.
      expect(await tx.auditEvent.count({ where: { id: appended.id } })).toBe(1);
      return appended;
    });

    expect(row).toMatchObject({ ownerId: ALICE, type: "read", summary: READ_ENTRY.summary });
    expect(await db.auditEvent.count()).toBe(1);
  });

  it("rolls the row back with the caller's transaction", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await append(tx, ALICE, READ_ENTRY);
        throw new Error("the recorded action failed");
      }),
    ).rejects.toThrow("the recorded action failed");

    expect(await db.auditEvent.count()).toBe(0);
  });
});
