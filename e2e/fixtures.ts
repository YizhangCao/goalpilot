import { test as base, expect, type Page } from "@playwright/test";

/**
 * `page` is signed in as the E2E user through the test-only sign-in path
 * (POST /api/test/sign-in, on only with E2E_TEST_AUTH=1 outside production).
 * `page.request` shares the page's cookies, so API calls are signed in too.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const res = await page.request.post("/api/test/sign-in");
    expect(res.status(), "test sign-in").toBe(204);
    await provide(page);
  },
});

/** Deletes every goal of the signed-in user through the API. */
export async function deleteAllGoals(page: Page): Promise<void> {
  const res = await page.request.get("/api/goals");
  expect(res.ok()).toBe(true);
  for (const goal of (await res.json()) as { id: string }[]) {
    expect((await page.request.delete(`/api/goals/${goal.id}`)).status()).toBe(204);
  }
}

export { expect };
