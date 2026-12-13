import { expect, test } from "./fixtures";
import { executeOnTestDb } from "./test-db";

// `page` is signed in as the E2E user ("e2e-user", see e2e/fixtures.ts). Each
// test starts with no import, no calendar source and no audit rows for that
// user (test database only; deleting an import deletes its busy times).
test.beforeEach(() => {
  executeOnTestDb(`
    DELETE FROM "IcsImport" WHERE "ownerId" = 'e2e-user';
    DELETE FROM "CalendarSetting" WHERE "ownerId" = 'e2e-user';
    DELETE FROM "AuditEvent" WHERE "ownerId" = 'e2e-user';
  `);
});

// The upload limit, MAX_ICS_BYTES in src/server/calendar/ics/upload.ts (a
// server-only module, so it can't be imported here).
const MAX_ICS_BYTES = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

/** An instant as an ICS UTC date-time, for example 20261215T170000Z. */
function icsTime(date: Date): string {
  return date
    .toISOString()
    .replace(/\.\d{3}/, "")
    .replace(/[-:]/g, "");
}

/** A calendar with one event tomorrow at 17:00 UTC, repeated daily `count` times. */
function calendar(count: number, extraLines: string[] = []): string {
  const start = new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS + DAY_MS + 17 * 3_600_000);
  const end = new Date(start.getTime() + 3_600_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GoalPilot E2E//EN",
    "BEGIN:VEVENT",
    "UID:e2e-daily@test",
    "DTSTAMP:20261201T000000Z",
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(end)}`,
    `RRULE:FREQ=DAILY;COUNT=${count}`,
    "SUMMARY:Private appointment",
    ...extraLines,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** A valid calendar just under the limit: one event with a long, folded description. */
function almostOneMegabyte(): string {
  const short = calendar(1, ["DESCRIPTION:a"]);
  const room = MAX_ICS_BYTES - 1024 - short.length;
  // Each folded line is CRLF, a space and 73 characters: 76 bytes.
  const folds = Array.from({ length: Math.floor(room / 76) }, () => ` ${"a".repeat(73)}`);
  return calendar(1, ["DESCRIPTION:a", ...folds]);
}

function file(name: string, text: string) {
  return { name, mimeType: "text/calendar", buffer: Buffer.from(text) };
}

test("upload an .ics file: its busy times are imported, the uploaded calendar is chosen, and the read is audited", async ({
  page,
}) => {
  await page.goto("/settings");
  const upload = page.getByRole("form", { name: "Upload a calendar file" });
  await expect(upload.getByText("No calendar file imported yet.")).toBeVisible();

  await upload.getByLabel(/Calendar file/).setInputFiles(file("calendar.ics", calendar(3)));
  await upload.getByRole("button", { name: "Import" }).click();

  await expect(upload.getByRole("status")).toContainText("Imported 3 busy times, covering until");
  // Nothing from the file is shown, not even the event's title.
  await expect(page.getByText("Private appointment")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("radio", { name: "Uploaded calendar (.ics)" })).toBeChecked();
  await expect(upload.getByText(/^Last import: .*, 3 busy times, covering until /)).toBeVisible();

  await page.goto("/audit?type=read");
  const entries = page.getByRole("list", { name: "Audit log" }).getByRole("listitem");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("ics");
  await expect(entries.first()).not.toContainText("Private appointment");
});

test("a file just under 1 MB is imported, and a larger one is refused with a clear message", async ({
  page,
}) => {
  await page.goto("/settings");
  const upload = page.getByRole("form", { name: "Upload a calendar file" });
  const input = upload.getByLabel(/Calendar file/);
  const big = almostOneMegabyte();
  expect(Buffer.byteLength(big)).toBeGreaterThan(MAX_ICS_BYTES - 2048);
  expect(Buffer.byteLength(big)).toBeLessThanOrEqual(MAX_ICS_BYTES);

  await input.setInputFiles(file("big.ics", big));
  await upload.getByRole("button", { name: "Import" }).click();
  await expect(upload.getByRole("status")).toContainText("Imported 1 busy time, covering until");

  await input.setInputFiles(file("too-big.ics", "x".repeat(MAX_ICS_BYTES + 1)));
  await upload.getByRole("button", { name: "Import" }).click();
  await expect(upload.getByRole("alert")).toHaveText("The file is larger than 1 MB.");
});

test("a file that isn't a calendar is refused with a clear message and changes nothing", async ({
  page,
}) => {
  await page.goto("/settings");
  const upload = page.getByRole("form", { name: "Upload a calendar file" });

  await upload.getByLabel(/Calendar file/).setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a calendar"),
  });
  await upload.getByRole("button", { name: "Import" }).click();

  await expect(upload.getByRole("alert")).toHaveText("Choose an .ics calendar file.");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Not connected" })).toBeChecked();
  await expect(upload.getByText("No calendar file imported yet.")).toBeVisible();
});
