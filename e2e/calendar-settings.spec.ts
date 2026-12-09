import { expect, test } from "@playwright/test";

test("choose Demo calendar from the home page, and the choice is kept", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Calendar settings" }).click();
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
