import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seedUsers } from "../../../test/seed-users";
import { db } from "@/server/db";

const ALICE = "owner-alice";

async function goalFor(ownerId: string) {
  return db.goal.create({
    data: { ownerId, title: "Thesis draft", targetDate: new Date("2026-12-20T00:00:00Z") },
  });
}

const BLOCK = {
  start: new Date("2026-12-14T17:00:00Z"),
  end: new Date("2026-12-14T18:00:00Z"),
  reason: "Free 1-hour window, deadline in 6 days, 100% left",
};

beforeEach(async () => {
  await seedUsers(ALICE);
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Suggestion model: matches src/lib/approval/queue.ts", () => {
  it("a Suggestion stores owner, goal, start, end, reason, pending status and empty transitions", async () => {
    const goal = await goalFor(ALICE);

    const saved = await db.suggestion.create({
      data: { ownerId: ALICE, goalId: goal.id, ...BLOCK },
    });

    expect(saved).toMatchObject({
      ownerId: ALICE,
      goalId: goal.id,
      ...BLOCK,
      status: "pending",
      transitions: [],
    });
  });

  it("deleting its goal or its owner deletes it", async () => {
    const goal = await goalFor(ALICE);
    await db.suggestion.create({ data: { ownerId: ALICE, goalId: goal.id, ...BLOCK } });
    await db.goal.delete({ where: { id: goal.id } });
    expect(await db.suggestion.count()).toBe(0);

    const other = await goalFor(ALICE);
    await db.suggestion.create({ data: { ownerId: ALICE, goalId: other.id, ...BLOCK } });
    await db.user.delete({ where: { id: ALICE } });
    expect(await db.suggestion.count()).toBe(0);
  });
});
