import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CoacheeGoalList } from "@/components/coachee-goal-list";
import { getCurrentOwnerId } from "@/server/auth";
import { listCoacheeGoals } from "@/server/services/coaching";

export const metadata: Metadata = { title: "Coaching · GoalPilot" };

async function Goals({ params }: Pick<PageProps<"/coach/[userId]">, "params">) {
  // Per coach and per request: never prerender past this point (awaiting
  // params alone doesn't opt into request time).
  await connection();
  const { userId } = await params;
  // Null unless this coach has an active link to the user: a user who never
  // invited them looks the same as one who doesn't exist.
  const goals = await listCoacheeGoals(await getCurrentOwnerId(), userId);
  if (!goals) notFound();
  return (
    <CoacheeGoalList
      goals={goals.map((goal) => ({
        id: goal.id,
        title: goal.title,
        targetDate: goal.targetDate.toISOString().slice(0, 10),
        progress: goal.progress,
        status: goal.status,
      }))}
    />
  );
}

export default function CoacheePage({ params }: PageProps<"/coach/[userId]">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Goals</h1>
        <Link href="/coach" className="text-sm underline">
          People you coach
        </Link>
      </div>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Read only.</p>
      <section className="mt-6">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading goals…</p>}>
          <Goals params={params} />
        </Suspense>
      </section>
    </main>
  );
}
