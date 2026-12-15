import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { getCurrentOwnerId } from "@/server/auth";
import { UnauthorizedError } from "@/server/errors";
import { acceptInvite, hashInviteToken } from "@/server/services/coach-links";
import { seedUsers } from "../../../../test/seed-users";
import { POST } from "./route";

vi.mock("@/server/auth", () => ({ getCurrentOwnerId: vi.fn() }));
const asUser = (id: string) => vi.mocked(getCurrentOwnerId).mockResolvedValue(id);

beforeEach(async () => {
  await seedUsers("alice", "carol");
  asUser("alice");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("POST /api/coach-links", () => {
  it("creates an invite for the signed-in user and returns its link once, uncached", async () => {
    const res = await POST();

    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ status: "invited" });
    expect(body.invitePath).toMatch(/^\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(body).not.toHaveProperty("tokenHash");

    const token = body.invitePath.slice("/invite/".length);
    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: body.id } });
    expect(stored).toMatchObject({ userId: "alice", tokenHash: hashInviteToken(token) });
    expect(await acceptInvite("carol", token)).toEqual({ ok: true, userId: "alice" });
  });

  it("returns 401 and creates nothing when signed out", async () => {
    vi.mocked(getCurrentOwnerId).mockRejectedValue(new UnauthorizedError());

    expect((await POST()).status).toBe(401);
    expect(await db.coachLink.count()).toBe(0);
  });
});
