import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { getCurrentOwnerId } from "@/server/auth";
import { UnauthorizedError } from "@/server/errors";
import { createInvite } from "@/server/services/coach-links";
import { seedUsers } from "../../../../../test/seed-users";
import { POST } from "./route";

vi.mock("@/server/auth", () => ({ getCurrentOwnerId: vi.fn() }));
const asUser = (id: string) => vi.mocked(getCurrentOwnerId).mockResolvedValue(id);

function accept(body: unknown) {
  return new Request("http://localhost/api/invites/accept", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

let token: string;

beforeEach(async () => {
  await seedUsers("alice", "carol", "dave");
  token = (await createInvite("alice")).token;
  asUser("carol");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("POST /api/invites/accept", () => {
  it("accepts the invite for the signed-in coach", async () => {
    const res = await POST(accept({ token }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "alice" });
    expect(await db.coachLink.count({ where: { coachId: "carol", status: "active" } })).toBe(1);
  });

  it("ignores a coach ID in the body: the coach is always the signed-in user", async () => {
    await POST(accept({ token, coachId: "dave" }));

    expect(await db.coachLink.count({ where: { coachId: "dave" } })).toBe(0);
    expect(await db.coachLink.count({ where: { coachId: "carol", status: "active" } })).toBe(1);
  });

  it("answers a used token with 409 and a plain message", async () => {
    await POST(accept({ token }));
    asUser("dave");

    const res = await POST(accept({ token }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "This invite link has already been used.",
      reason: "used",
    });
  });

  it("answers the user's own invite with 400", async () => {
    asUser("alice");

    const res = await POST(accept({ token }));
    expect(res.status).toBe(400);
    expect((await res.json()).reason).toBe("own_invite");
  });

  it("answers an unknown or malformed token with 404, without echoing it", async () => {
    for (const bad of ["A".repeat(43), "<script>", 42]) {
      const res = await POST(accept({ token: bad }));
      expect(res.status).toBe(404);
      const body = await res.text();
      expect(body).not.toContain("<script>");
      expect(JSON.parse(body).reason).toBe("invalid");
    }
  });

  it("answers a body that isn't JSON with 400", async () => {
    expect((await POST(accept("not json"))).status).toBe(400);
  });

  it("returns 401 when signed out and accepts nothing", async () => {
    vi.mocked(getCurrentOwnerId).mockRejectedValue(new UnauthorizedError());

    expect((await POST(accept({ token }))).status).toBe(401);
    expect(await db.coachLink.count({ where: { status: "active" } })).toBe(0);
  });
});
