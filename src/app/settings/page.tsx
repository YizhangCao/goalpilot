import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CalendarSourceForm } from "@/components/calendar-source-form";
import { IcsUploadForm } from "@/components/ics-upload-form";
import { getCurrentOwnerId } from "@/server/auth";
import { DEMO_TIME_ZONE } from "@/server/calendar/demo";
import { ICS_ERROR_MESSAGES } from "@/server/calendar/ics/errors";
import { MAX_ICS_BYTES } from "@/server/calendar/ics/upload";
import { calendarSourceOptions } from "@/server/calendar/sources";
import { getCalendarSourceChoice } from "@/server/services/calendar-settings";
import { getIcsImport } from "@/server/services/ics-import";
import { saveCalendarSource, uploadIcsCalendar } from "./actions";

export const metadata: Metadata = { title: "Calendar settings · GoalPilot" };

async function CalendarSourceSetting() {
  // The choice is per owner and per request: never prerender it into the static shell.
  await connection();
  const current = (await getCalendarSourceChoice(await getCurrentOwnerId())) ?? "none";
  return (
    // Keyed by the saved choice, so an upload that selects the uploaded
    // calendar shows it once the page refreshes.
    <CalendarSourceForm
      key={current}
      current={current}
      options={calendarSourceOptions()}
      action={saveCalendarSource}
    />
  );
}

async function IcsUpload() {
  await connection();
  const imported = await getIcsImport(await getCurrentOwnerId());
  return (
    <IcsUploadForm
      current={
        imported && {
          importedAt: imported.importedAt.toISOString(),
          coversUntil: imported.range.end.toISOString(),
          events: imported.events,
        }
      }
      timeZone={DEMO_TIME_ZONE}
      maxBytes={MAX_ICS_BYTES}
      tooLargeMessage={ICS_ERROR_MESSAGES.too_large}
      action={uploadIcsCalendar}
    />
  );
}

export default function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Calendar settings</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        The planner reads only busy times from this source, never event titles or descriptions.
      </p>
      <section className="mt-6 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <CalendarSourceSetting />
        </Suspense>
      </section>
      <section className="mt-6 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <IcsUpload />
        </Suspense>
      </section>
    </main>
  );
}
