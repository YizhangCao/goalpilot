import { afterEach, describe, expect, it, vi } from "vitest";
import { FAKE_AUTH_ENV } from "../../test/fake-auth-env";

async function loadConfig() {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgres://unused");
  for (const [key, value] of Object.entries(FAKE_AUTH_ENV)) vi.stubEnv(key, value);
  return (await import("./auth-config")).authConfig;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

type ProviderLike = {
  id: string;
  options?: { authorization?: { params?: { scope?: string } } };
};

function providers(config: { providers: unknown[] }): ProviderLike[] {
  return config.providers.map((p) =>
    typeof p === "function" ? (p as () => ProviderLike)() : (p as ProviderLike),
  );
}

describe("authConfig (#32)", () => {
  it("signs in with Google only", async () => {
    const config = await loadConfig();
    expect(providers(config).map((p) => p.id)).toEqual(["google"]);
  });

  it("requests exactly the openid email profile scopes, and no Calendar scope", async () => {
    const [google] = providers(await loadConfig());
    const scope = google.options?.authorization?.params?.scope;
    expect(scope?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
    expect(scope).not.toMatch(/calendar/i);
  });

  it("stores users and sessions with the Prisma adapter (database sessions)", async () => {
    const config = await loadConfig();
    expect(config.adapter).toBeDefined();
    expect(config.session?.strategy).toBe("database");
  });

  it("puts the database user's ID on the session, so getCurrentOwnerId can read it", async () => {
    const config = await loadConfig();
    const session = { user: { name: "Ada", email: "ada@example.test" }, expires: "2027-01-01" };
    const result = await (
      config.callbacks?.session as unknown as (p: object) => Promise<{ user: { id?: string } }>
    )?.({ session, user: { id: "user-123", email: "ada@example.test" } });
    expect(result?.user.id).toBe("user-123");
    expect(result?.user).not.toHaveProperty("emailVerified");
  });

  it("sends signed-out users to the app's own sign-in page", async () => {
    const config = await loadConfig();
    expect(config.pages?.signIn).toBe("/sign-in");
  });
});
