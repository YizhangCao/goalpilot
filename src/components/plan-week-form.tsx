"use client";

import Link from "next/link";
import { useActionState } from "react";

/** What the "Plan my week" form shows after the server action runs. */
export type PlanWeekState =
  | { status: "idle" }
  | {
      status: "planned";
      saved: number;
      /** Goals with no free time before their target date (YYYY-MM-DD). */
      noFreeTime: { title: string; targetDate: string }[];
    }
  | { status: "not_connected" }
  | { status: "error"; message: string };

interface Props {
  action: () => Promise<PlanWeekState>;
}

const IDLE: PlanWeekState = { status: "idle" };

// Target dates are stored as UTC midnight, so format them in UTC.
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatDate(isoDate: string): string {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

export function PlanWeekForm({ action }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);

  return (
    <form action={formAction} className="space-y-3">
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        Plan my week
      </button>

      {state.status === "planned" && (
        <>
          <p role="status" className="text-sm text-green-700 dark:text-green-400">
            Saved {state.saved} {state.saved === 1 ? "suggestion" : "suggestions"} to the approval
            queue.
          </p>
          {state.saved > 0 && (
            <Link href="/queue" className="w-fit text-sm underline">
              Review them in the approval queue
            </Link>
          )}
          {state.noFreeTime.length > 0 && (
            <ul aria-label="Goals with no free time" className="list-disc pl-5 text-sm">
              {state.noFreeTime.map((goal) => (
                <li key={`${goal.title}-${goal.targetDate}`}>
                  {goal.title}: No free time before {formatDate(goal.targetDate)}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {state.status === "not_connected" && (
        <p role="status" className="text-sm">
          Choose a calendar source in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          first, then plan your week.
        </p>
      )}
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
    </form>
  );
}
