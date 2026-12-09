import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CalendarSourceForm } from "@/components/calendar-source-form";
import { getCurrentOwnerId } from "@/server/auth";
import { calendarSourceOptions } from "@/server/calendar/sources";
import { getCalendarSourceChoice } from "@/server/services/calendar-settings";
import { saveCalendarSource } from "./actions";

export const metadata: Metadata = { title: "Calendar settings · GoalPilot" };

async function CalendarSourceSetting() {
  // The choice is per owner and per request: never prerender it into the static shell.
  await connection();
  const current = await getCalendarSourceChoice(await getCurrentOwnerId());
  return (
    <CalendarSourceForm
      current={current ?? "none"}
      options={calendarSourceOptions()}
      action={saveCalendarSource}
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
    </main>
  );
}
