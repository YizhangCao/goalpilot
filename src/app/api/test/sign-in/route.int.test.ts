import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { seedUsers } from "../../../../../test/seed-users";

const COOKIE = "authjs.session-token";

/** Loads the route with a fresh env (env.ts caches the parsed values). */
async function loadRoute(env: { NODE_ENV: string; E2E_TEST_AUTH?: string }) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", env.NODE_ENV);
  vi.stubEnv("E2E_TEST_AUTH", env.E2E_TEST_AUTH);
  return import("./route");
}

const signInRequest = () =>
  new Request("http://localhost:3100/api/test/sign-in", { method: "POST" });

beforeEach(async () => {
  await seedUsers();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("POST /api/test/sign-in (#32, E2E only)", () => {
  it("returns 404 and creates no session when NODE_ENV is production, even with E2E_TEST_AUTH=1", async () => {
    const { POST } = await loadRoute({ NODE_ENV: "production", E2E_TEST_AUTH: "1" });

    const res = await POST(signInRequest());

    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await db.session.count()).toBe(0);
    expect(await db.user.count()).toBe(0);
  });

  it("returns 404 and creates no session on Vercel, even in development with E2E_TEST_AUTH=1", async () => {
    vi.stubEnv("VERCEL", "1");
    const { POST } = await loadRoute({ NODE_ENV: "development", E2E_TEST_AUTH: "1" });

    const res = await POST(signInRequest());

    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await db.session.count()).toBe(0);
    expect(await db.user.count()).toBe(0);
  });

  it("returns 404 when E2E_TEST_AUTH is unset", async () => {
    const { POST } = await loadRoute({ NODE_ENV: "test" });

    const res = await POST(signInRequest());

    expect(res.status).toBe(404);
    expect(await db.session.count()).toBe(0);
  });

  it("with the flag outside production, signs in the E2E user with an httpOnly session cookie", async () => {
    const { POST } = await loadRoute({ NODE_ENV: "test", E2E_TEST_AUTH: "1" });

    const res = await POST(signInRequest());

    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(new RegExp(`^${COOKIE}=`));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    const token = cookie.slice(COOKIE.length + 1).split(";")[0];

    const session = await db.session.findUnique({ where: { sessionToken: token } });
    expect(session?.expires.getTime()).toBeGreaterThan(Date.now());
    const user = await db.user.findUnique({ where: { id: session!.userId } });
    expect(user?.email).toBe("e2e-user@example.test");
  });

  it("reuses the same E2E user on a second sign-in", async () => {
    const { POST } = await loadRoute({ NODE_ENV: "test", E2E_TEST_AUTH: "1" });

    await POST(signInRequest());
    await POST(signInRequest());

    expect(await db.user.count()).toBe(1);
    expect(await db.session.count()).toBe(2);
  });
});
