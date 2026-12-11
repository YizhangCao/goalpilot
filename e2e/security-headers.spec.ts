import { expect, test } from "@playwright/test";

test("page responses carry the security headers", async ({ request }) => {
  const res = await request.get("/");
  expect(res.ok()).toBe(true);
  const headers = res.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain(
    "form-action 'self' https://accounts.google.com",
  );
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
});

test("the CSP blocks nothing the app loads", async ({ page }) => {
  // Collect violations from the first script that runs on each page.
  await page.addInitScript(() => {
    const w = window as unknown as { __cspViolations: string[] };
    w.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  const consoleViolations: string[] = [];
  page.on("console", (msg) => {
    if (msg.text().includes("Content Security Policy")) consoleViolations.push(msg.text());
  });

  for (const path of ["/", "/goals"]) {
    const res = await page.goto(path);
    expect(res?.headers()["content-security-policy"]).toBeTruthy();
    await page.waitForLoadState("networkidle");
    const violations = await page.evaluate(
      () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
    );
    expect(violations, `CSP violations on ${path}`).toEqual([]);
  }
  expect(consoleViolations).toEqual([]);
});
