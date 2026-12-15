import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { getCurrentOwnerId } from "@/server/auth";
import { UnauthorizedError } from "@/server/errors";
import { acceptInvite, createInvite } from "@/server/services/coach-links";
import { createGoal } from "@/server/services/goals";
import { seedUsers } from "../../../../../../test/seed-users";
import { POST } from "./route";

vi.mock("@/server/auth", () => ({ getCurrentOwnerId: vi.fn() }));
const asUser = (id: string) => vi.mocked(getCurrentOwnerId).mockResolvedValue(id);

function comment(goalId: string, body: unknown) {
  return [
    new Request(`http://localhost/api/goals/${goalId}/comments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: goalId }) },
  ] as const;
}

let goalId: string;

beforeEach(async () => {
  await seedUsers("alice", "carol", "dave");
  goalId = (await createGoal("alice", { title: "Apply", targetDate: "2026-12-20" })).id;
  const { token } = await createInvite("alice");
  const accepted = await acceptInvite("carol", token);
  if (!accepted.ok) throw new Error(`accept failed: ${accepted.reason}`);
  asUser("carol");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("POST /api/goals/[id]/comments (#30)", () => {
  it("adds the signed-in coach's comment and answers 201 with it", async () => {
    const res = await POST(...comment(goalId, { body: "  Nice work  " }));

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toMatchObject({ goalId, body: "Nice work" });
    expect(Object.keys(json).sort()).toEqual(["body", "createdAt", "goalId", "id"]);
    expect(await db.comment.findFirst({ where: { goalId } })).toMatchObject({
      authorId: "carol",
    });
  });

  it("ignores an author or goal in the body: the author is the signed-in coach", async () => {
    await POST(...comment(goalId, { body: "Hi", authorId: "dave", goalId: "other" }));

    expect(await db.comment.count({ where: { authorId: "dave" } })).toBe(0);
    expect(await db.comment.count({ where: { authorId: "carol", goalId } })).toBe(1);
  });

  it("answers 404 when the signed-in user has no active link to the goal's owner", async () => {
    asUser("dave");

    const res = await POST(...comment(goalId, { body: "Hi" }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Goal not found" });
    expect(await db.comment.count()).toBe(0);
  });

  it("answers 404 for a goal that doesn't exist, the same as one without a link", async () => {
    const res = await POST(...comment("cjld2cjxh0000qzrmn831i7rn", { body: "Hi" }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Goal not found" });
  });

  it("answers 400 for a malformed goal id", async () => {
    const res = await POST(...comment("not-a-cuid", { body: "Hi" }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid goal id" });
  });

  it.each([
    ["empty", { body: "" }, "Comment can't be empty"],
    ["missing", {}, "Comment can't be empty"],
    [
      "over 1000 characters",
      { body: "x".repeat(1001) },
      "Comment must be 1000 characters or fewer",
    ],
  ])("answers 400 with a field message for an %s body", async (_label, body, message) => {
    const res = await POST(...comment(goalId, body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid input", fields: { body: [message] } });
    expect(await db.comment.count()).toBe(0);
  });

  it("answers 400 for a body that isn't JSON", async () => {
    const res = await POST(...comment(goalId, "{not json"));

    expect(res.status).toBe(400);
  });

  it("answers 401 when nobody is signed in", async () => {
    vi.mocked(getCurrentOwnerId).mockRejectedValue(new UnauthorizedError());

    const res = await POST(...comment(goalId, { body: "Hi" }));

    expect(res.status).toBe(401);
    expect(await db.comment.count()).toBe(0);
  });
});
