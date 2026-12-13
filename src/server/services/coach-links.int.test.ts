import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../../test/seed-users";
import { createInvite, INVITE_TTL_DAYS, listCoachLinks } from "./coach-links";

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
});
