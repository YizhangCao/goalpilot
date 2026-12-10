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

type RedirectCallback = (p: { url: string; baseUrl: string }) => string | Promise<string>;

async function redirectCallback(): Promise<RedirectCallback> {
  const config = await loadConfig();
  const redirect = (config.callbacks as { redirect?: unknown } | undefined)?.redirect;
  expect(redirect, "authConfig.callbacks.redirect").toBeTypeOf("function");
  return redirect as RedirectCallback;
}

describe("authConfig.callbacks.redirect (#32)", () => {
  const baseUrl = "http://localhost:3000";

  it("returns the user to the relative path they asked for", async () => {
    const redirect = await redirectCallback();
    expect(await redirect({ url: "/goals?sort=date", baseUrl })).toBe(
      "http://localhost:3000/goals?sort=date",
    );
  });

  it("keeps an absolute URL on exactly the same origin (Auth.js passes the stored callbackUrl back absolute)", async () => {
    const redirect = await redirectCallback();
    expect(await redirect({ url: "http://localhost:3000/invite/abc?token=x", baseUrl })).toBe(
      "http://localhost:3000/invite/abc?token=x",
    );
  });

  it.each<[string, string]>([
    ["another origin", "https://evil.example/goals"],
    ["the protocol-relative path", "//evil.example"],
    ["the slash-backslash path", "/\\evil.example"],
    ["the encoded protocol-relative path", "/%2F%2Fevil.example"],
    ["the look-alike host", "http://localhost:3000.evil.example/goals"],
    ["another port", "http://localhost:3001/goals"],
    ["another scheme", "https://localhost:3000/goals"],
    ["the same origin with a protocol-relative path", "http://localhost:3000//evil.example"],
  ])("falls back to the home page for %s (%s)", async (_label, url) => {
    const redirect = await redirectCallback();
    expect(await redirect({ url, baseUrl })).toBe("http://localhost:3000/");
  });
});
