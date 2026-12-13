import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaderRules, securityHeaders } from "./headers";

/** Parses a CSP header into a map from directive name to its sources. */
function parseCsp(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of csp.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) directives.set(name, sources);
  }
  return directives;
}

function headerValue(isDev: boolean, key: string): string | undefined {
  return securityHeaders({ isDev }).find((h) => h.key === key)?.value;
}

describe("security headers", () => {
  it("applies the headers to every path", () => {
    const rules = securityHeaderRules({ isDev: false });
    expect(rules).toEqual([{ source: "/:path*", headers: securityHeaders({ isDev: false }) }]);
  });

  it.each([[false], [true]])("sends every required header (isDev %s)", (isDev) => {
    expect(headerValue(isDev, "Content-Security-Policy")).toBe(contentSecurityPolicy({ isDev }));
    expect(headerValue(isDev, "X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue(isDev, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerValue(isDev, "X-Frame-Options")).toBe("DENY");
    expect(headerValue(isDev, "Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains",
    );
  });

  it("is a single-line header value", () => {
    expect(contentSecurityPolicy({ isDev: false })).not.toMatch(/[\r\n]/);
  });
});

describe("content security policy", () => {
  const prod = parseCsp(contentSecurityPolicy({ isDev: false }));
  const dev = parseCsp(contentSecurityPolicy({ isDev: true }));

  it("forbids framing the app", () => {
    expect(prod.get("frame-ancestors")).toEqual(["'none'"]);
  });

  it("loads everything from the app's own origin by default", () => {
    expect(prod.get("default-src")).toEqual(["'self'"]);
    expect(prod.get("connect-src")).toEqual(["'self'"]);
    expect(prod.get("object-src")).toEqual(["'none'"]);
    expect(prod.get("base-uri")).toEqual(["'self'"]);
  });

  it("lets the sign-in form post redirect to Google and nowhere else", () => {
    expect(prod.get("form-action")).toEqual(["'self'", "https://accounts.google.com"]);
  });

  it("allows 'unsafe-eval' for scripts only in development", () => {
    expect(prod.get("script-src")).toEqual(["'self'", "'unsafe-inline'"]);
    expect(dev.get("script-src")).toEqual(["'self'", "'unsafe-inline'", "'unsafe-eval'"]);
  });

  it("is otherwise the same in development and production", () => {
    const withoutScripts = (csp: Map<string, string[]>) =>
      [...csp].filter(([name]) => name !== "script-src");
    expect(withoutScripts(dev)).toEqual(withoutScripts(prod));
  });
});
