import { expect, test } from "./fixtures";
import { executeOnTestDb } from "./test-db";

// The app has no path that writes audit rows from a browser (append-only, and no
// planner yet), so this test seeds them straight into the test database.
// `page` is signed in as the E2E user ("e2e-user", see e2e/fixtures.ts); the
// other owner's row must not show.
const CLEAR = `DELETE FROM "AuditEvent" WHERE "ownerId" IN ('e2e-user', 'e2e-other-user');`;

const SEED = `${CLEAR}
INSERT INTO "AuditEvent" ("id", "ownerId", "type", "summary", "createdAt") VALUES
  ('e2e-audit-read', 'e2e-user', 'read',
   '{"source":"google_calendar","range":{"start":"2026-12-09T00:00:00.000Z","end":"2026-12-16T00:00:00.000Z"}}',
   '2026-12-09T09:00:00.000Z'),
  ('e2e-audit-decision', 'e2e-user', 'decision',
   '{"suggestionId":"cjld2cjxh0009qzrmn831i7rn","decision":"approved"}',
   '2026-12-09T10:00:00.000Z'),
  ('e2e-audit-other', 'e2e-other-user', 'decision',
   '{"suggestionId":"cjld2cjxh0008qzrmn831i7rn","decision":"rejected"}',
   '2026-12-09T11:00:00.000Z');`;

test.beforeEach(() => executeOnTestDb(SEED));

test.afterAll(() => executeOnTestDb(CLEAR));

test("the audit page renders with no errors in the browser console", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/audit");
  await expect(page.getByRole("list", { name: "Audit log" }).getByRole("listitem")).toHaveCount(2);
  await page.waitForLoadState("networkidle");

  expect(errors).toEqual([]);
});

test("shows only the owner's audit entries, newest first, filtered by type", async ({ page }) => {
  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();

  const entries = page.getByRole("list", { name: "Audit log" }).getByRole("listitem");
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(0)).toContainText("Decision");
  await expect(entries.nth(0)).toContainText("approved");
  await expect(entries.nth(1)).toContainText("Read");
  // The other owner's entry is not shown.
  await expect(page.getByText("rejected")).toHaveCount(0);

  const filters = page.getByRole("navigation", { name: "Filter by type" });
  await filters.getByRole("link", { name: "Read" }).click();
  await expect(page).toHaveURL(/\/audit\?type=read$/);
  await expect(entries).toHaveCount(1);
  await expect(entries.nth(0)).toContainText("google_calendar");

  await filters.getByRole("link", { name: "Write" }).click();
  await expect(page.getByText("No audit entries yet.")).toBeVisible();

  await filters.getByRole("link", { name: "All" }).click();
  await expect(entries).toHaveCount(2);
});

test("falls back to all entries when the type filter is not a known type", async ({ page }) => {
  await page.goto("/audit?type=bogus");

  const entries = page.getByRole("list", { name: "Audit log" }).getByRole("listitem");
  await expect(entries).toHaveCount(2);
  const filters = page.getByRole("navigation", { name: "Filter by type" });
  await expect(filters.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
});
