import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { getCurrentOwnerId } from "@/server/auth";
import { UnauthorizedError } from "@/server/errors";
import { acceptInvite, createInvite } from "@/server/services/coach-links";
import { listCoacheeGoals } from "@/server/services/coaching";
import { seedUsers } from "../../../../../../test/seed-users";
import { POST } from "./route";

vi.mock("@/server/auth", () => ({ getCurrentOwnerId: vi.fn() }));
const asUser = (id: string) => vi.mocked(getCurrentOwnerId).mockResolvedValue(id);

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const revoke = (id: string) =>
  new Request(`http://localhost/api/coach-links/${id}/revoke`, { method: "POST" });

let linkId: string;

beforeEach(async () => {
  await seedUsers("alice", "bob", "carol");
  const { link, token } = await createInvite("alice");
  await acceptInvite("carol", token);
  linkId = link.id;
  asUser("alice");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("POST /api/coach-links/[id]/revoke", () => {
  it("revokes the user's own link and returns 204", async () => {
    const res = await POST(revoke(linkId), ctx(linkId));

    expect(res.status).toBe(204);
    expect(await listCoacheeGoals("carol", "alice")).toBeNull();
  });

  it("returns 404 for another user's link and leaves it active", async () => {
    asUser("bob");

    const res = await POST(revoke(linkId), ctx(linkId));

    expect(res.status).toBe(404);
    expect(await listCoacheeGoals("carol", "alice")).toEqual([]);
  });

  it("returns 404 for a link that is already revoked", async () => {
    await POST(revoke(linkId), ctx(linkId));

    expect((await POST(revoke(linkId), ctx(linkId))).status).toBe(404);
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getCurrentOwnerId).mockRejectedValue(new UnauthorizedError());

    expect((await POST(revoke(linkId), ctx(linkId))).status).toBe(401);
    expect(await listCoacheeGoals("carol", "alice")).toEqual([]);
  });
});
