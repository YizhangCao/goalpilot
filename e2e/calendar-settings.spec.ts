import { expect, test } from "./fixtures";

// `page` is signed in as the E2E user (e2e/fixtures.ts). Under `next dev`, "/" reloads itself repeatedly in Playwright (see the
// reload-loop issue), so the home link is checked in the served HTML and the
// flow starts at /settings.
test("the home page links to Calendar settings", async ({ request }) => {
  const res = await request.get("/");
  expect(res.ok()).toBe(true);
  expect(await res.text()).toMatch(/<a [^>]*href="\/settings"[^>]*>Calendar settings<\/a>/);
});

test("choose Demo calendar on the settings page, and the choice is kept", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Calendar settings" })).toBeVisible();

  const notConnected = page.getByRole("radio", { name: "Not connected" });
  const demo = page.getByRole("radio", { name: "Demo calendar" });
  const save = page.getByRole("button", { name: "Save" });

  // Start from Not connected (test database only).
  await notConnected.check();
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await page.reload();
  await expect(notConnected).toBeChecked();

  await demo.check();
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Saved.");

  await page.reload();
  await expect(demo).toBeChecked();
  await expect(notConnected).not.toBeChecked();
});
