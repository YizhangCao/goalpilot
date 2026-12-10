import type { Adapter, AdapterAccount } from "@auth/core/adapters";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../test/seed-users";
import { authConfig } from "./auth-config";

const adapter = authConfig.adapter as Required<Adapter>;

beforeEach(async () => {
  await seedUsers();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Auth.js Prisma adapter tables (#32)", () => {
  it("creates a user, links a Google account and resolves a session to the user", async () => {
    const user = await adapter.createUser({
      id: "ignored",
      email: "ada@example.test",
      emailVerified: null,
      name: "Ada",
    });
    await adapter.linkAccount({
      userId: user.id,
      type: "oidc",
      provider: "google",
      providerAccountId: "google-sub-123",
      scope: "openid email profile",
    } as AdapterAccount);
    await adapter.createSession({
      sessionToken: "session-token-1",
      userId: user.id,
      expires: new Date(Date.now() + 60_000),
    });

    expect(
      await adapter.getUserByAccount({ provider: "google", providerAccountId: "google-sub-123" }),
    ).toMatchObject({ id: user.id, email: "ada@example.test" });
    const found = await adapter.getSessionAndUser("session-token-1");
    expect(found?.user.id).toBe(user.id);
  });

  it("refuses a goal whose owner is not an existing user", async () => {
    await expect(
      db.goal.create({
        data: { ownerId: "dev-user", title: "Orphan", targetDate: new Date("2026-12-20") },
      }),
    ).rejects.toThrow();
  });

  it("deletes a user's goals and sessions with the user", async () => {
    await seedUsers("carol");
    await db.goal.create({
      data: { ownerId: "carol", title: "Goal", targetDate: new Date("2026-12-20") },
    });
    await adapter.createSession({
      sessionToken: "session-token-2",
      userId: "carol",
      expires: new Date(Date.now() + 60_000),
    });

    await adapter.deleteUser("carol");

    expect(await db.goal.count({ where: { ownerId: "carol" } })).toBe(0);
    expect(await adapter.getSessionAndUser("session-token-2")).toBeNull();
  });
});
