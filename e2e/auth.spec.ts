import { expect, test } from "@playwright/test";
import { deleteAllGoals } from "./fixtures";

// Issue #32: sign in → create a goal → sign out. Signs in through the
// test-only path (E2E_TEST_AUTH=1, never in production) instead of Google.
// The full flow with planner suggestions, approval and the audit log moves to
// the approval-queue E2E (#25).
test("sign in, create a goal, sign out", async ({ page }) => {
  // Signed out: the protected page sends us to /sign-in, remembering /goals.
  await page.goto("/goals");
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fgoals$/);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  expect((await page.request.get("/api/goals")).status()).toBe(401);

  // Sign in (test-only path), then start with no goals.
  expect((await page.request.post("/api/test/sign-in")).status()).toBe(204);
  await deleteAllGoals(page);

  await page.goto("/goals");
  await expect(page.getByRole("heading", { name: "Goals" })).toBeVisible();

  // Create a goal.
  const form = page.getByRole("form", { name: "New goal" });
  await form.getByLabel("Title").fill("Finish the sign-in PR");
  await form.getByLabel("Target date").fill("2026-12-15");
  await form.getByRole("button", { name: "Add goal" }).click();
  const goals = page.getByRole("list", { name: "Goals" }).getByRole("listitem");
  await expect(goals).toHaveCount(1);
  await expect(goals.first()).toContainText("Finish the sign-in PR");

  // Sign out: back to the home page, and /goals and the API are closed again.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/goals");
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fgoals$/);
  expect((await page.request.get("/api/goals")).status()).toBe(401);
});
