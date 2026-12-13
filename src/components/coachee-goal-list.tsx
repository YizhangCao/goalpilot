import type { GoalStatus } from "@/lib/schemas/goal";
import { CoachCommentForm } from "./coach-comment-form";
import { formatCommentDate, formatTargetDate, STATUS_LABELS } from "./goal-view";

/** A goal as a coach sees it: no description, nothing to edit. */
export type CoacheeGoalView = {
  id: string;
  title: string;
  /** YYYY-MM-DD (UTC) */
  targetDate: string;
  progress: number;
  status: GoalStatus;
};

/** One of this coach's own comments (#30). The body is plain text. */
export type CoachCommentView = { id: string; body: string; /** ISO datetime */ createdAt: string };

/**
 * The goals of a user this coach coaches (#29): read-only, plus a comment form
 * per goal and the coach's own comments on it (#30).
 */
export function CoacheeGoalList({
  goals,
  comments = {},
}: {
  goals: CoacheeGoalView[];
  /** The coach's comments by goal ID, oldest first. */
  comments?: Record<string, CoachCommentView[]>;
}) {
  if (goals.length === 0) {
    return <p className="text-sm text-zinc-500">No goals yet.</p>;
  }
  return (
    <ul aria-label="Goals" className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {goals.map((goal) => {
        const own = comments[goal.id] ?? [];
        return (
          <li key={goal.id} className="py-3">
            <p className="font-medium break-words">{goal.title}</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Due {formatTargetDate(goal.targetDate)} · {goal.progress}% ·{" "}
              {STATUS_LABELS[goal.status]}
            </p>
            {own.length > 0 && (
              <ul
                aria-label={`Your comments on ${goal.title}`}
                className="mt-2 flex flex-col gap-2"
              >
                {own.map((comment) => (
                  <li key={comment.id} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                    <p className="text-sm break-words whitespace-pre-line">{comment.body}</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {formatCommentDate(comment.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <CoachCommentForm goalId={goal.id} goalTitle={goal.title} />
          </li>
        );
      })}
    </ul>
  );
}
