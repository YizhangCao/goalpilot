import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Issue #11: the goal list keeps keyboard focus after Edit, Save, Cancel and Delete.

// Start each test with no goals for the E2E owner (test database only).
test.beforeEach(async ({ request }) => {
  const res = await request.get("/api/goals");
  expect(res.ok()).toBe(true);
  for (const goal of (await res.json()) as { id: string }[]) {
    expect((await request.delete(`/api/goals/${goal.id}`)).status()).toBe(204);
  }
});

async function createGoals(request: APIRequestContext, titles: string[]) {
  for (const [i, title] of titles.entries()) {
    const res = await request.post("/api/goals", {
      data: { title, targetDate: `2027-03-0${i + 1}` },
    });
    expect(res.status()).toBe(201);
  }
}

function goalItem(page: Page, title: string) {
  return page.getByRole("list", { name: "Goals" }).getByRole("listitem").filter({ hasText: title });
}

async function openEditWithKeyboard(page: Page, title: string) {
  const edit = goalItem(page, title).getByRole("button", { name: "Edit" });
  await edit.focus();
  await page.keyboard.press("Enter");
  return goalItem(page, title).getByRole("form", { name: "Edit goal" });
}

test("opening the edit form moves focus to its Title field", async ({ page, request }) => {
  await createGoals(request, ["Goal A"]);
  await page.goto("/goals");

  const form = await openEditWithKeyboard(page, "Goal A");
  await expect(form).toBeVisible();
  await expect(form.getByLabel("Title")).toBeFocused();
});

test("after a successful Save, focus moves to that goal's Edit button", async ({
  page,
  request,
}) => {
  await createGoals(request, ["Goal A", "Goal B"]);
  await page.goto("/goals");

  const form = await openEditWithKeyboard(page, "Goal B");
  await form.getByLabel("Progress").fill("20");
  await form.getByRole("button", { name: "Save" }).click();

  const item = goalItem(page, "Goal B");
  await expect(item).toContainText("20%");
  await expect(item.getByRole("button", { name: "Edit" })).toBeFocused();
});

test("after Cancel, focus moves to that goal's Edit button", async ({ page, request }) => {
  await createGoals(request, ["Goal A", "Goal B"]);
  await page.goto("/goals");

  const form = await openEditWithKeyboard(page, "Goal B");
  await form.getByRole("button", { name: "Cancel" }).click();

  const item = goalItem(page, "Goal B");
  await expect(item.getByRole("form", { name: "Edit goal" })).toHaveCount(0);
  await expect(item.getByRole("button", { name: "Edit" })).toBeFocused();
});

test("after a failed Save, the form stays open and focus is not on body", async ({
  page,
  request,
}) => {
  await createGoals(request, ["Goal A"]);
  await page.goto("/goals");

  const form = await openEditWithKeyboard(page, "Goal A");
  await form.getByLabel("Title").fill("");
  await form.getByRole("button", { name: "Save" }).click();

  await expect(form.getByText("Title is required")).toBeVisible();
  await expect(form).toBeVisible();
  await expect(page.locator("body")).not.toBeFocused();
});

test("after a delete is confirmed, focus moves to the next goal, the previous goal or the New goal Title", async ({
  page,
  request,
}) => {
  await createGoals(request, ["Goal A", "Goal B", "Goal C"]);
  await page.goto("/goals");
  const goals = page.getByRole("list", { name: "Goals" }).getByRole("listitem");

  // Deleting a goal in the middle focuses the next goal's Edit button.
  page.once("dialog", (dialog) => dialog.accept());
  await goalItem(page, "Goal B").getByRole("button", { name: "Delete" }).click();
  await expect(goals).toHaveCount(2);
  await expect(goalItem(page, "Goal C").getByRole("button", { name: "Edit" })).toBeFocused();

  // Deleting the last goal focuses the previous goal's Edit button.
  page.once("dialog", (dialog) => dialog.accept());
  await goalItem(page, "Goal C").getByRole("button", { name: "Delete" }).click();
  await expect(goals).toHaveCount(1);
  await expect(goalItem(page, "Goal A").getByRole("button", { name: "Edit" })).toBeFocused();

  // Deleting the only goal focuses the New goal form's Title field.
  page.once("dialog", (dialog) => dialog.accept());
  await goalItem(page, "Goal A").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No goals yet")).toBeVisible();
  await expect(page.getByRole("form", { name: "New goal" }).getByLabel("Title")).toBeFocused();
});

test("dismissing the delete confirm leaves focus on Delete", async ({ page, request }) => {
  await createGoals(request, ["Goal A", "Goal B"]);
  await page.goto("/goals");

  const del = goalItem(page, "Goal B").getByRole("button", { name: "Delete" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await del.click();

  await expect(page.getByRole("list", { name: "Goals" }).getByRole("listitem")).toHaveCount(2);
  await expect(del).toBeFocused();
});
