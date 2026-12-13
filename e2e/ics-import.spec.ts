import { deleteAllGoals, expect, test } from "./fixtures";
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

/**
 * A valid calendar of exactly the limit: one event with a long, folded
 * description. With the multipart framing the request is over 1 MB, the
 * default Server Action body limit.
 */
function exactlyOneMegabyte(): string {
  let room = MAX_ICS_BYTES - Buffer.byteLength(calendar(1, ["DESCRIPTION:a"]));
  // A folded line is CRLF, a space and its text: 76 bytes with 73 characters.
  let full = Math.floor(room / 76);
  room -= full * 76;
  // The last line needs at least one character: 4 bytes.
  if (room < 4) {
    full -= 1;
    room += 76;
  }
  const folds = Array.from({ length: full }, () => ` ${"a".repeat(73)}`);
  return calendar(1, ["DESCRIPTION:a", ...folds, ` ${"a".repeat(room - 3)}`]);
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

test("a file of exactly 1 MB is imported, and a larger one is refused with a clear message", async ({
  page,
}) => {
  await page.goto("/settings");
  const upload = page.getByRole("form", { name: "Upload a calendar file" });
  const input = upload.getByLabel(/Calendar file/);
  const big = exactlyOneMegabyte();
  expect(Buffer.byteLength(big)).toBe(MAX_ICS_BYTES);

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

/** Today's date in the planner's zone (DEMO_TIME_ZONE), as an ICS date: 20261215. */
function todayInPlanningZone(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .replace(/-/g, "");
}

/** An all-day event every day from today for 9 days: the planning week is fully booked. */
function fullyBooked(): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GoalPilot E2E//EN",
    "BEGIN:VEVENT",
    "UID:e2e-booked@test",
    "DTSTAMP:20261201T000000Z",
    `DTSTART;VALUE=DATE:${todayInPlanningZone()}`,
    "RRULE:FREQ=DAILY;COUNT=9",
    "SUMMARY:Conference",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

test("the planner reads the uploaded calendar: a fully booked week leaves a goal no free time", async ({
  page,
}) => {
  await deleteAllGoals(page);
  await page.goto("/settings");
  const upload = page.getByRole("form", { name: "Upload a calendar file" });
  await upload.getByLabel(/Calendar file/).setInputFiles(file("booked.ics", fullyBooked()));
  await upload.getByRole("button", { name: "Import" }).click();
  await expect(upload.getByRole("status")).toContainText("Imported 9 busy times");

  // A goal due in two weeks would get blocks this week on a free calendar.
  const title = "Booked-week thesis";
  const due = new Date(Date.now() + 14 * DAY_MS).toISOString().slice(0, 10);
  await page.goto("/goals");
  const form = page.getByRole("form", { name: "New goal" });
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Target date").fill(due);
  await form.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByRole("list", { name: "Goals" })).toContainText(title);

  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(page.getByText(/Saved 0 suggestions to the approval queue/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Goals with no free time" })).toContainText(
    `${title}: No free time before`,
  );
});
