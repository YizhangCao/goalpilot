import { expect, test, type Locator, type Page } from "@playwright/test";

// Issue #10: goal form error messages for invalid progress (and other fields).
// Start each test with no goals for the E2E owner (test database only).
test.beforeEach(async ({ request }) => {
  const res = await request.get("/api/goals");
  expect(res.ok()).toBe(true);
  for (const goal of (await res.json()) as { id: string }[]) {
    expect((await request.delete(`/api/goals/${goal.id}`)).status()).toBe(204);
  }
});

// zod's built-in wording, which no user-facing goal error should show.
const ZOD_DEFAULT =
  /Invalid input|expected .* received|Too (big|small)|expected (number|string|int)/;

function newGoalForm(page: Page): Locator {
  return page.getByRole("form", { name: "New goal" });
}

async function openEditForm(page: Page): Promise<Locator> {
  const form = newGoalForm(page);
  await form.getByLabel("Title").fill("[verify] edit target");
  await form.getByLabel("Target date").fill("2027-01-15");
  // Reset Progress: an earlier step may have left an invalid value in it.
  await form.getByLabel("Progress").fill("10");
  await form.getByRole("button", { name: "Add goal" }).click();
  const item = page
    .getByRole("list", { name: "Goals" })
    .getByRole("listitem")
    .filter({ hasText: "[verify] edit target" });
  await item.getByRole("button", { name: "Edit" }).click();
  return item.getByRole("form", { name: "Edit goal" });
}

test("progress above 100 or below 0 shows 'Progress must be between 0 and 100' on the New goal and Edit goal forms", async ({
  page,
}) => {
  await page.goto("/goals");
  const form = newGoalForm(page);
  await form.getByLabel("Title").fill("[verify] progress range");
  await form.getByLabel("Target date").fill("2027-01-15");

  for (const value of ["150", "-5"]) {
    await form.getByLabel("Progress").fill(value);
    await form.getByRole("button", { name: "Add goal" }).click();
    await expect(form.getByText("Progress must be between 0 and 100")).toBeVisible();
  }

  await form.getByLabel("Title").fill("");
  const edit = await openEditForm(page);
  await edit.getByLabel("Progress").fill("150");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByText("Progress must be between 0 and 100")).toBeVisible();
});

test("a non-whole progress such as 12.5 shows 'Progress must be a whole number'", async ({
  page,
}) => {
  await page.goto("/goals");
  const form = newGoalForm(page);
  await form.getByLabel("Title").fill("[verify] progress decimal");
  await form.getByLabel("Target date").fill("2027-01-15");
  await form.getByLabel("Progress").fill("12.5");
  await form.getByRole("button", { name: "Add goal" }).click();
  await expect(form.getByText("Progress must be a whole number")).toBeVisible();
});

test("the progress field gets aria-invalid='true' and aria-describedby pointing to the message", async ({
  page,
}) => {
  await page.goto("/goals");
  const form = newGoalForm(page);
  await form.getByLabel("Title").fill("[verify] progress aria");
  await form.getByLabel("Target date").fill("2027-01-15");
  const progress = form.getByLabel("Progress");
  await progress.fill("150");
  await form.getByRole("button", { name: "Add goal" }).click();

  await expect(progress).toHaveAttribute("aria-invalid", "true");
  const describedBy = await progress.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  const message = page.locator(`[id="${describedBy}"]`);
  await expect(message).toBeVisible();
  await expect(progress).toHaveAccessibleDescription((await message.textContent()) ?? "");
});

test("no other user-facing goal error shows zod's default wording", async ({ page }) => {
  await page.goto("/goals");
  const form = newGoalForm(page);

  // Target date left empty.
  await form.getByLabel("Title").fill("[verify] empty date");
  await form.getByRole("button", { name: "Add goal" }).click();
  const targetDate = form.getByLabel("Target date");
  await expect(targetDate).toHaveAttribute("aria-invalid", "true");
  const describedBy = await targetDate.getAttribute("aria-describedby");
  const message = page.locator(`[id="${describedBy}"]`);
  await expect(message).toBeVisible();
  await expect(message).not.toHaveText(ZOD_DEFAULT);
});
