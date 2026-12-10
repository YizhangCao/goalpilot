import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_AUTH_ENV } from "../../test/fake-auth-env";

// Replace Auth.js's session lookup; everything else in auth.ts is real.
const authMock = vi.fn();
vi.mock("next-auth", () => ({
  default: () => ({ handlers: {}, auth: authMock, signIn: vi.fn(), signOut: vi.fn() }),
}));

async function loadAuth(env: Record<string, string | undefined> = {}) {
  vi.resetModules();
  const all = { DATABASE_URL: "postgres://unused", NODE_ENV: "test", ...FAKE_AUTH_ENV, ...env };
  for (const [key, value] of Object.entries(all)) vi.stubEnv(key, value);
  return import("./auth");
}

beforeEach(() => {
  authMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getCurrentOwnerId (#32)", () => {
  it("returns the signed-in user's ID", async () => {
    authMock.mockResolvedValue({ user: { id: "user-123", email: "ada@example.test" } });
    const { getCurrentOwnerId } = await loadAuth();
    await expect(getCurrentOwnerId()).resolves.toBe("user-123");
  });

  it("throws UnauthorizedError when signed out", async () => {
    authMock.mockResolvedValue(null);
    const { getCurrentOwnerId } = await loadAuth();
    const { UnauthorizedError } = await import("@/server/errors");
    await expect(getCurrentOwnerId()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("throws UnauthorizedError when the session has no user ID", async () => {
    authMock.mockResolvedValue({ user: { email: "ada@example.test" } });
    const { getCurrentOwnerId } = await loadAuth();
    const { UnauthorizedError } = await import("@/server/errors");
    await expect(getCurrentOwnerId()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("no longer falls back to DEV_OWNER_ID when signed out", async () => {
    authMock.mockResolvedValue(null);
    const { getCurrentOwnerId } = await loadAuth({
      NODE_ENV: "development",
      DEV_OWNER_ID: "yizhang",
    });
    const { UnauthorizedError } = await import("@/server/errors");
    await expect(getCurrentOwnerId()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("works in production (the stub refused to)", async () => {
    authMock.mockResolvedValue({ user: { id: "user-123" } });
    const { getCurrentOwnerId } = await loadAuth({ NODE_ENV: "production" });
    await expect(getCurrentOwnerId()).resolves.toBe("user-123");
  });
});
