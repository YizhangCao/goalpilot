// Security headers for every response, applied by `headers()` in next.config.ts.
// The CSP is static, not nonce-based, so pages keep their static shells; see
// the A05 notes in docs/security.md for the trade-off.

type Options = { isDev: boolean };
type Header = { key: string; value: string };

export function contentSecurityPolicy({ isDev }: Options): string {
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    // Next.js inlines its bootstrap and RSC payload scripts, so a static CSP
    // needs 'unsafe-inline'. React's dev tooling (React Refresh, server error
    // stacks) needs 'unsafe-eval', in development only.
    ["script-src", ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:"]],
    ["font-src", ["'self'"]],
    // 'self' also covers the same-origin HMR websocket in development.
    ["connect-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    // Chrome applies form-action to the redirect after a form posts, and the
    // sign-in form's server action redirects to Google.
    ["form-action", ["'self'", "https://accounts.google.com"]],
    ["frame-ancestors", ["'none'"]],
  ];
  return directives.map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");
}

export function securityHeaders(options: Options): Header[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // For browsers that predate CSP frame-ancestors.
    { key: "X-Frame-Options", value: "DENY" },
    // Browsers ignore HSTS over plain http, so it's harmless on localhost.
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  ];
}

/** The `headers()` rules for next.config.ts. */
export function securityHeaderRules(options: Options) {
  return [{ source: "/:path*", headers: securityHeaders(options) }];
}
