import { NextRequest } from "next/server";
import { getRedirectUrl, unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.fn();
vi.mock("@/server/auth", () => ({ auth: authMock }));

const { config, proxy } = await import("./proxy");

const request = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));

beforeEach(() => {
  authMock.mockReset();
});

describe("proxy (#32)", () => {
  it("redirects a signed-out request for /goals to /sign-in with the page as callbackUrl", async () => {
    authMock.mockResolvedValue(null);
    const res = await proxy(request("/goals?sort=date"));
    const location = new URL(getRedirectUrl(res)!);
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("callbackUrl")).toBe("/goals?sort=date");
  });

  it("lets a signed-in request for /goals through", async () => {
    authMock.mockResolvedValue({ user: { id: "user-123" } });
    const res = await proxy(request("/goals"));
    expect(getRedirectUrl(res)).toBeNull();
  });

  it.each(["/", "/sign-in"])(
    "lets a signed-out request for the public page %s through",
    async (path) => {
      authMock.mockResolvedValue(null);
      const res = await proxy(request(path));
      expect(getRedirectUrl(res)).toBeNull();
    },
  );

  it.each(["/goals", "/goals/abc", "/audit"])("runs on page %s (protected by default)", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  it.each(["/api/goals", "/api/auth/callback/google", "/_next/static/chunk.js", "/favicon.ico"])(
    "does not run on %s (API routes check the session themselves)",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    },
  );
});
