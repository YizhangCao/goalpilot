import type { GoalStatus } from "@/lib/schemas/goal";
import { formatTargetDate, STATUS_LABELS } from "./goal-view";

/** A goal as a coach sees it: no description, nothing to edit. */
export type CoacheeGoalView = {
  id: string;
  title: string;
  /** YYYY-MM-DD (UTC) */
  targetDate: string;
  progress: number;
  status: GoalStatus;
};

/** Read-only list of the goals of a user this coach coaches (#29). */
export function CoacheeGoalList({ goals }: { goals: CoacheeGoalView[] }) {
  if (goals.length === 0) {
    return <p className="text-sm text-zinc-500">No goals yet.</p>;
  }
  return (
    <ul aria-label="Goals" className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {goals.map((goal) => (
        <li key={goal.id} className="py-3">
          <p className="font-medium">{goal.title}</p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Due {formatTargetDate(goal.targetDate)} · {goal.progress}% ·{" "}
            {STATUS_LABELS[goal.status]}
          </p>
        </li>
      ))}
    </ul>
  );
}
