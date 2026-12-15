import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../../test/seed-users";
import { ApprovalError, approveSuggestion, listQueue, rejectSuggestion } from "./approval";
import { append, list as listAudit } from "./audit";
import { getCalendarSourceChoice, setCalendarSourceChoice } from "./calendar-settings";
import { acceptInvite, createInvite } from "./coach-links";
import * as coaching from "./coaching";
import { createGoal, deleteGoal, listGoals, updateGoal } from "./goals";

// Issue #29, criterion 6, enforced in the data layer (docs/architecture.md
// Decision 4): an active coach link grants read access to goals through
// `coaching.ts` and nothing else.
const ALICE = "user-alice";
const COACH = "coach-carol";

beforeEach(async () => {
  await seedUsers(ALICE, COACH);
  const { token } = await createInvite(ALICE);
  const result = await acceptInvite(COACH, token);
  if (!result.ok) throw new Error(`accept failed: ${result.reason}`);
});

afterAll(async () => {
  await db.$disconnect();
});

describe("an active coach can't write the user's goals", () => {
  it("can't edit them", async () => {
    const goal = await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" });

    expect(await updateGoal(COACH, goal.id, { title: "Changed", progress: 100 })).toBeNull();
    expect(await db.goal.findUniqueOrThrow({ where: { id: goal.id } })).toMatchObject({
      title: "Apply",
      progress: 0,
    });
  });

  it("can't delete them", async () => {
    const goal = await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" });

    expect(await deleteGoal(COACH, goal.id)).toBe(false);
    expect(await db.goal.count({ where: { id: goal.id } })).toBe(1);
  });

  it("can't create them: a goal the coach creates is the coach's own", async () => {
    const goal = await createGoal(COACH, { title: "Mine", targetDate: "2026-12-20" });

    expect(goal.ownerId).toBe(COACH);
    expect(await listGoals(ALICE)).toEqual([]);
  });

  it("gets no access through the owner's own services", async () => {
    await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" });

    expect(await listGoals(COACH)).toEqual([]);
  });
});

describe("an active coach can't reach the user's queue, audit log or calendar setting", () => {
  const NOW = new Date("2026-12-14T12:00:00Z");

  // ALICE's pending suggestion, an audit row and her calendar source, while
  // COACH holds an active link to her (from the top-level beforeEach).
  async function seedAlice() {
    await db.calendarSetting.deleteMany();
    await db.auditEvent.deleteMany();
    const goal = await createGoal(ALICE, { title: "Apply", targetDate: "2026-12-20" });
    const suggestion = await db.suggestion.create({
      data: {
        ownerId: ALICE,
        goalId: goal.id,
        start: new Date("2026-12-15T17:00:00Z"),
        end: new Date("2026-12-15T18:00:00Z"),
        reason: "Free 1-hour window, deadline in 6 days, 100% left",
      },
    });
    await db.$transaction((tx) =>
      append(tx, ALICE, {
        type: "read",
        summary: {
          source: "demo",
          range: { start: "2026-12-14T12:00:00Z", end: "2026-12-21T12:00:00Z" },
        },
      }),
    );
    await setCalendarSourceChoice(ALICE, { source: "demo" });
    return suggestion;
  }

  it("sees none of the user's queue, audit log or calendar setting", async () => {
    await seedAlice();

    // The user's own data is there...
    expect((await listQueue(ALICE)).pending).toHaveLength(1);
    expect(await listAudit(ALICE)).toHaveLength(1);
    expect(await getCalendarSourceChoice(ALICE)).toBe("demo");
    // ...and the coach reaches none of it.
    expect(await listQueue(COACH)).toEqual({ pending: [], decided: [] });
    expect(await listAudit(COACH)).toEqual([]);
    expect(await getCalendarSourceChoice(COACH)).toBeNull();
  });

  it("can't approve or reject the user's suggestion, which stays pending", async () => {
    const suggestion = await seedAlice();

    await expect(approveSuggestion(COACH, suggestion.id, NOW)).rejects.toThrow(ApprovalError);
    await expect(rejectSuggestion(COACH, suggestion.id, NOW)).rejects.toThrow(ApprovalError);

    expect(await db.suggestion.findUniqueOrThrow({ where: { id: suggestion.id } })).toMatchObject({
      status: "pending",
      transitions: [],
    });
    // No decision, and no calendar read made on the coach's behalf.
    expect(await db.auditEvent.count()).toBe(1);
  });
});

describe("the coach-facing module reaches goals and comments only", () => {
  const source = readFileSync(new URL("./coaching.ts", import.meta.url), "utf8");

  it("exports the goal reads and the comment functions (#30), nothing else", () => {
    expect(Object.keys(coaching).sort()).toEqual([
      "addCoacheeComment",
      "listCoacheeComments",
      "listCoacheeGoals",
      "listCoachees",
    ]);
  });

  it("imports nothing that reaches calendar, suggestion, brief or audit data", () => {
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).sort();
    expect(imports).toEqual([
      "@/generated/prisma/client",
      "@/lib/schemas/comment",
      "@/lib/schemas/goal",
      "@/server/db",
      "zod",
    ]);
  });

  it("queries only the goal, coach link and comment tables", () => {
    const models = new Set([...source.matchAll(/\bdb\.(\w+)\./g)].map((m) => m[1]));
    expect([...models].sort()).toEqual(["coachLink", "comment", "goal"]);
  });

  it("makes one kind of write: creating a comment (#30)", () => {
    const writes = [
      ...source.matchAll(
        /\.(\w+)\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\w*\(/g,
      ),
    ].map((m) => `${m[1]}.${m[2]}`);
    expect(writes).toEqual(["comment.create"]);
    expect(source).not.toMatch(/\$executeRaw|\$queryRaw|\$transaction/);
  });
});
