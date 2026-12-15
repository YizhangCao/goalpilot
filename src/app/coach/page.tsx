import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentOwnerId } from "@/server/auth";
import { listCoachees } from "@/server/services/coaching";

export const metadata: Metadata = { title: "People you coach · GoalPilot" };

async function Coachees() {
  await connection();
  const coachees = await listCoachees(await getCurrentOwnerId());
  if (coachees.length === 0) {
    return (
      <p className="text-sm text-zinc-500">
        Nobody yet. When someone sends you an invite link, open it to start coaching them.
      </p>
    );
  }
  return (
    <ul aria-label="People you coach" className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {coachees.map((coachee) => (
        <li key={coachee.userId} className="py-3">
          <Link href={`/coach/${encodeURIComponent(coachee.userId)}`} className="underline">
            {coachee.displayName}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function CoachPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">People you coach</h1>
        <Link href="/goals" className="text-sm underline">
          Your goals
        </Link>
      </div>
      <section className="mt-6">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Coachees />
        </Suspense>
      </section>
    </main>
  );
}
