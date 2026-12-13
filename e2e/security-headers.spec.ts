import { expect, test, type Page } from "@playwright/test";
import { test as signedInTest } from "./fixtures";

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

/**
 * Opens each path and expects it to load with a CSP header, end on that same
 * path (no redirect), and report no CSP violation, either as a
 * `securitypolicyviolation` event or as a console message.
 */
async function expectNoCspViolations(page: Page, paths: string[]): Promise<void> {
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

  for (const path of paths) {
    const res = await page.goto(path);
    expect(res?.headers()["content-security-policy"]).toBeTruthy();
    expect(new URL(page.url()).pathname, `${path} loads without a redirect`).toBe(path);
    await page.waitForLoadState("networkidle");
    const violations = await page.evaluate(
      () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
    );
    expect(violations, `CSP violations on ${path}`).toEqual([]);
  }
  expect(consoleViolations).toEqual([]);
}

test("the CSP blocks nothing on the signed-out pages", async ({ page }) => {
  await expectNoCspViolations(page, ["/", "/sign-in"]);
});

signedInTest("the CSP blocks nothing on the signed-in goals page", async ({ page }) => {
  await expectNoCspViolations(page, ["/goals"]);
});
