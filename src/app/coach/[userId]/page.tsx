import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CoacheeGoalList, type CoachCommentView } from "@/components/coachee-goal-list";
import { getCurrentOwnerId } from "@/server/auth";
import { listCoacheeComments, listCoacheeGoals } from "@/server/services/coaching";

export const metadata: Metadata = { title: "Coaching · GoalPilot" };

async function Goals({ params }: Pick<PageProps<"/coach/[userId]">, "params">) {
  // Per coach and per request: never prerender past this point (awaiting
  // params alone doesn't opt into request time).
  await connection();
  const { userId } = await params;
  const coachId = await getCurrentOwnerId();
  // Both are null unless this coach has an active link to the user: a user who
  // never invited them looks the same as one who doesn't exist.
  const [goals, comments] = await Promise.all([
    listCoacheeGoals(coachId, userId),
    listCoacheeComments(coachId, userId),
  ]);
  if (!goals) notFound();

  // The coach's own comments by goal ID, oldest first (#30).
  const byGoal: Record<string, CoachCommentView[]> = {};
  for (const { goalId, createdAt, ...comment } of comments ?? []) {
    (byGoal[goalId] ??= []).push({ ...comment, createdAt: createdAt.toISOString() });
  }

  return (
    <CoacheeGoalList
      goals={goals.map((goal) => ({
        id: goal.id,
        title: goal.title,
        targetDate: goal.targetDate.toISOString().slice(0, 10),
        progress: goal.progress,
        status: goal.status,
      }))}
      comments={byGoal}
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
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        You can comment on these goals, but not change them. Only you and this person see your
        comments.
      </p>
      <section className="mt-6">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading goals…</p>}>
          <Goals params={params} />
        </Suspense>
      </section>
    </main>
  );
}
