"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { GoalForm, NEW_GOAL_TITLE_ID } from "./goal-form";
import {
  formatCommentDate,
  formatTargetDate,
  STATUS_LABELS,
  type GoalCommentView,
  type GoalView,
} from "./goal-view";

type GoalItemProps = {
  goal: GoalView;
  comments: GoalCommentView[];
  registerEditButton: (id: string, button: HTMLButtonElement | null) => void;
  onDeleted: (id: string) => void;
};

export function GoalList({
  goals,
  comments = {},
}: {
  goals: GoalView[];
  /** Coach comments by goal ID, oldest first (#30). */
  comments?: Record<string, GoalCommentView[]>;
}) {
  const editButtons = useRef(new Map<string, HTMLButtonElement>());

  function registerEditButton(id: string, button: HTMLButtonElement | null) {
    if (button) editButtons.current.set(id, button);
    else editButtons.current.delete(id);
  }

  // The deleted row takes the focused Delete button with it: move focus to the
  // next goal, else the previous one, else the New goal form once the list is empty.
  function onDeleted(id: string) {
    const index = goals.findIndex((goal) => goal.id === id);
    const target = goals[index + 1] ?? goals[index - 1];
    const next = target ? editButtons.current.get(target.id) : null;
    (next ?? document.getElementById(NEW_GOAL_TITLE_ID))?.focus();
  }

  return (
    <ul aria-label="Goals" className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {goals.map((goal) => (
        <GoalItem
          key={goal.id}
          goal={goal}
          comments={comments[goal.id] ?? []}
          registerEditButton={registerEditButton}
          onDeleted={onDeleted}
        />
      ))}
    </ul>
  );
}

function GoalItem({ goal, comments, registerEditButton, onDeleted }: GoalItemProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const editButton = useRef<HTMLButtonElement>(null);
  const focusEditOnClose = useRef(false);

  // Closing the form unmounts the control that had focus, so hand it back to Edit.
  useEffect(() => {
    if (!editing && focusEditOnClose.current) {
      focusEditOnClose.current = false;
      editButton.current?.focus();
    }
  }, [editing]);

  function closeForm() {
    focusEditOnClose.current = true;
    setEditing(false);
  }

  function onDelete() {
    if (!window.confirm(`Delete "${goal.title}"? This can't be undone.`)) return;
    startDelete(async () => {
      const res = await fetch(`/api/goals/${goal.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        setError("Could not delete the goal");
        return;
      }
      onDeleted(goal.id);
      router.refresh();
    });
  }

  return (
    <li className="py-4">
      {editing ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium break-words">{goal.title}</h3>
          <GoalForm mode="edit" goal={goal} onDone={closeForm} />
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="font-medium break-words">{goal.title}</h3>
            <p className="text-sm text-zinc-500">
              Due {formatTargetDate(goal.targetDate)} · {STATUS_LABELS[goal.status]}
            </p>
            {goal.description && (
              <p className="mt-1 text-sm break-words whitespace-pre-line">{goal.description}</p>
            )}
            <div className="mt-2 flex items-center gap-2">
              <div
                role="progressbar"
                aria-label={`Progress for ${goal.title}`}
                aria-valuenow={goal.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-40 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
              >
                <div className="h-full bg-emerald-600" style={{ width: `${goal.progress}%` }} />
              </div>
              <span className="text-sm tabular-nums">{goal.progress}%</span>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              ref={(button) => {
                editButton.current = button;
                registerEditButton(goal.id, button);
              }}
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
            >
              {/* The visible label starts the accessible name (WCAG 2.5.3), so not aria-label.
                  The space sits outside the span: name computation trims the span's own text. */}
              Edit <span className="sr-only">{goal.title}</span>
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 disabled:opacity-60 dark:border-red-800 dark:text-red-400"
            >
              Delete <span className="sr-only">{goal.title}</span>
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {comments.length > 0 && (
        <ul aria-label={`Comments on ${goal.title}`} className="mt-3 flex flex-col gap-2">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
              <p className="text-sm break-words whitespace-pre-line">{comment.body}</p>
              <p className="mt-1 text-xs text-zinc-500">
                {comment.authorName} · {formatCommentDate(comment.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
