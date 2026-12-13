import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../../test/seed-users";
import { acceptInvite, createInvite, INVITE_TTL_DAYS, listCoachLinks } from "./coach-links";

// Issue #29: a user invites a coach with a one-time link (no email is sent).
const ALICE = "user-alice";
const BOB = "user-bob";
const NOW = new Date("2026-12-12T12:00:00.000Z");

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

beforeEach(async () => {
  await seedUsers(ALICE, BOB);
});

afterAll(async () => {
  await db.$disconnect();
});

describe("createInvite", () => {
  it("stores an invited link for the user and returns its one-time token", async () => {
    const { link, token } = await createInvite(ALICE, NOW);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(link).toMatchObject({ userId: ALICE, coachId: null, status: "invited" });
    expect(link.expiresAt.getTime() - NOW.getTime()).toBe(INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  });

  it("stores only a hash of the token, never the token itself", async () => {
    const { link, token } = await createInvite(ALICE, NOW);

    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("gives every invite a different token", async () => {
    const first = await createInvite(ALICE, NOW);
    const second = await createInvite(ALICE, NOW);
    expect(first.token).not.toBe(second.token);
  });

  it("rejects an empty user", async () => {
    await expect(createInvite("", NOW)).rejects.toThrow();
    expect(await db.coachLink.count()).toBe(0);
  });
});

describe("listCoachLinks", () => {
  it("returns only the user's own links, newest first, without token hashes", async () => {
    const older = await createInvite(ALICE, NOW);
    const newer = await createInvite(ALICE, new Date(NOW.getTime() + 60_000));
    await createInvite(BOB, NOW);

    const links = await listCoachLinks(ALICE);
    expect(links.map((l) => l.id)).toEqual([newer.link.id, older.link.id]);
    for (const link of links) expect(link).not.toHaveProperty("tokenHash");
  });

  it("names the coach on an accepted link, so the user knows whom to revoke", async () => {
    await seedUsers(ALICE, "coach-erin");
    await db.user.update({ where: { id: "coach-erin" }, data: { name: "Erin E." } });
    const { token } = await createInvite(ALICE, NOW);
    await createInvite(ALICE, new Date(NOW.getTime() + 60_000));
    await acceptInvite("coach-erin", token, NOW);

    const links = await listCoachLinks(ALICE);
    expect(links.map((l) => l.coachName)).toEqual([null, "Erin E."]);
  });
});

describe("acceptInvite", () => {
  const COACH = "coach-carol";
  const OTHER_COACH = "coach-dave";
  const LATER = new Date(NOW.getTime() + 60 * 60 * 1000);

  beforeEach(async () => {
    await seedUsers(ALICE, BOB, COACH, OTHER_COACH);
  });

  it("makes the link active for the signed-in coach", async () => {
    const { link, token } = await createInvite(ALICE, NOW);

    expect(await acceptInvite(COACH, token, LATER)).toEqual({ ok: true, userId: ALICE });
    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored).toMatchObject({ status: "active", coachId: COACH, acceptedAt: LATER });
  });

  it("refuses a token that was already used, by anyone", async () => {
    const { link, token } = await createInvite(ALICE, NOW);
    await acceptInvite(COACH, token, LATER);

    expect(await acceptInvite(OTHER_COACH, token, LATER)).toEqual({ ok: false, reason: "used" });
    expect(await acceptInvite(COACH, token, LATER)).toEqual({ ok: false, reason: "used" });
    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored.coachId).toBe(COACH);
  });

  it("lets only one of two coaches accepting at once win", async () => {
    const { token } = await createInvite(ALICE, NOW);

    const results = await Promise.all([
      acceptInvite(COACH, token, LATER),
      acceptInvite(OTHER_COACH, token, LATER),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.coachLink.count({ where: { status: "active" } })).toBe(1);
  });

  it("refuses an expired token and leaves the link invited", async () => {
    const { link, token } = await createInvite(ALICE, NOW);
    const expiry = new Date(NOW.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    expect(await acceptInvite(COACH, token, expiry)).toEqual({ ok: false, reason: "expired" });
    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored).toMatchObject({ status: "invited", coachId: null });
  });

  it("refuses unknown and malformed tokens", async () => {
    await createInvite(ALICE, NOW);
    const unknown = "A".repeat(43);

    for (const token of [unknown, "", "short", "A".repeat(44), "../".repeat(15), 42]) {
      expect(await acceptInvite(COACH, token as string, LATER)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
    expect(await db.coachLink.count({ where: { status: "active" } })).toBe(0);
  });

  it("refuses a revoked invite", async () => {
    const { link, token } = await createInvite(ALICE, NOW);
    await db.coachLink.update({ where: { id: link.id }, data: { status: "revoked" } });

    expect(await acceptInvite(COACH, token, LATER)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses the user's own invite", async () => {
    const { link, token } = await createInvite(ALICE, NOW);

    expect(await acceptInvite(ALICE, token, LATER)).toEqual({ ok: false, reason: "own_invite" });
    const stored = await db.coachLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(stored.status).toBe("invited");
  });

  it("refuses a second link between the same user and coach", async () => {
    const first = await createInvite(ALICE, NOW);
    await acceptInvite(COACH, first.token, LATER);
    const second = await createInvite(ALICE, NOW);

    expect(await acceptInvite(COACH, second.token, LATER)).toEqual({
      ok: false,
      reason: "already_coaching",
    });
    expect(await db.coachLink.count({ where: { status: "active" } })).toBe(1);
  });

  it("rejects an empty coach", async () => {
    const { token } = await createInvite(ALICE, NOW);
    await expect(acceptInvite("", token, LATER)).rejects.toThrow();
  });
});
