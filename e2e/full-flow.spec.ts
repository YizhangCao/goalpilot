import { deleteAllGoals, expect, test } from "./fixtures";
import { executeOnTestDb } from "./test-db";

// The core V1 flow (#25, moved from #32): sign in → create a goal → choose the
// demo calendar → Plan my week → approve a suggestion → the decision shows in
// /audit. `page` is signed in as the E2E user (e2e/fixtures.ts). Deleting the
// user's goals also deletes their suggestions; their audit rows are cleared so
// the decision filter shows only this run (test database only).
test.beforeEach(async ({ page }) => {
  await deleteAllGoals(page);
  await executeOnTestDb(`DELETE FROM "AuditEvent" WHERE "ownerId" = 'e2e-user';`);
});

test("the home page links to the approval queue", async ({ request }) => {
  // "/" reloads itself under `next dev` in Playwright, so check the served HTML.
  const res = await request.get("/");
  expect(res.ok()).toBe(true);
  expect(await res.text()).toMatch(/<a [^>]*href="\/queue"[^>]*>Approval queue<\/a>/);
});

test("create a goal, plan the week, approve a suggestion, and see the decision in the audit log", async ({
  page,
}) => {
  // Choose the demo calendar.
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Demo calendar" }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");

  // Create a goal due in two weeks, so the next 7 days have free time for it.
  const title = "Full-flow thesis draft";
  const due = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  await page.goto("/goals");
  const form = page.getByRole("form", { name: "New goal" });
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Target date").fill(due);
  await form.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByRole("list", { name: "Goals" })).toContainText(title);

  // Plan the week, then open the queue from the result.
  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(page.getByRole("status")).toContainText(
    /Saved [1-9]\d* suggestions? to the approval/,
  );
  await page.getByRole("link", { name: "Review them in the approval queue" }).click();
  await expect(page.getByRole("heading", { name: "Approval queue" })).toBeVisible();

  // Approve the soonest suggestion.
  const pending = page.getByRole("list", { name: "Pending suggestions" }).getByRole("listitem");
  // The list streams in after the page shell: wait for it before counting.
  await expect(pending.first()).toBeVisible();
  const before = await pending.count();
  await pending
    .first()
    .getByRole("button", { name: `Approve ${title}` })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText(`Approved ${title}.`);

  // It leaves the pending list and shows as approved under Decided.
  await expect(pending).toHaveCount(before - 1);
  const decided = page.getByRole("list", { name: "Decided suggestions" }).getByRole("listitem");
  await expect(decided).toHaveCount(1);
  await expect(decided.first()).toContainText(title);
  await expect(decided.first()).toContainText("Approved");

  // The decision is in the audit log.
  await page.goto("/audit?type=decision");
  const entries = page.getByRole("list", { name: "Audit log" }).getByRole("listitem");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Decision");
  await expect(entries.first()).toContainText("approved");
});
