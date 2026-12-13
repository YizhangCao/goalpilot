import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { GoalForm } from "@/components/goal-form";
import { GoalList } from "@/components/goal-list";
import { PlanWeekForm } from "@/components/plan-week-form";
import { SignOutButton } from "@/components/sign-out-button";
import type { GoalCommentView, GoalView } from "@/components/goal-view";
import { getCurrentOwnerId } from "@/server/auth";
import { listGoalComments, type GoalComment } from "@/server/services/comments";
import { listGoals, type Goal } from "@/server/services/goals";
import { planMyWeek } from "./actions";

export const metadata: Metadata = { title: "Goals · GoalPilot" };

function toView(goal: Goal): GoalView {
  return {
    id: goal.id,
    title: goal.title,
    description: goal.description,
    targetDate: goal.targetDate.toISOString().slice(0, 10),
    progress: goal.progress,
    status: goal.status,
  };
}

/** Coach comments by goal ID, keeping the service's oldest-first order (#30). */
function commentsByGoal(comments: GoalComment[]): Record<string, GoalCommentView[]> {
  const byGoal: Record<string, GoalCommentView[]> = {};
  for (const { goalId, createdAt, ...comment } of comments) {
    (byGoal[goalId] ??= []).push({ ...comment, createdAt: createdAt.toISOString() });
  }
  return byGoal;
}

async function Goals() {
  // Goals are per owner and per request: never prerender them into the static shell.
  await connection();
  const ownerId = await getCurrentOwnerId();
  const [goals, comments] = await Promise.all([listGoals(ownerId), listGoalComments(ownerId)]);
  if (goals.length === 0) {
    return <p className="text-sm text-zinc-500">No goals yet. Add one above.</p>;
  }
  return <GoalList goals={goals.map(toView)} comments={commentsByGoal(comments)} />;
}

export default function GoalsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Goals</h1>
        <div className="flex items-center gap-4">
          <Link href="/coaching" className="text-sm underline">
            Coaching
          </Link>
          <SignOutButton />
        </div>
      </div>

      <section
        aria-labelledby="new-goal"
        className="mt-6 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
      >
        <h2 id="new-goal" className="mb-3 text-lg font-medium">
          New goal
        </h2>
        <GoalForm mode="create" />
      </section>

      <section
        aria-labelledby="plan-week"
        className="mt-6 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
      >
        <h2 id="plan-week" className="mb-1 text-lg font-medium">
          Plan my week
        </h2>
        <p className="mb-3 text-sm text-zinc-500">
          Suggests time blocks for the next 7 days. Nothing changes until you approve them.
        </p>
        <PlanWeekForm action={planMyWeek} />
      </section>

      <section aria-label="Goal list" className="mt-8">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading goals…</p>}>
          <Goals />
        </Suspense>
      </section>
    </main>
  );
}
