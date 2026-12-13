"use client";

import { useActionState } from "react";

export type CalendarSourceChoice = "none" | string;

export type SaveCalendarSourceState =
  | { status: "idle" }
  | { status: "saved"; source: CalendarSourceChoice }
  | { status: "error"; message: string };

interface Props {
  current: CalendarSourceChoice;
  options: readonly { id: string; label: string }[];
  action: (prev: SaveCalendarSourceState, data: FormData) => Promise<SaveCalendarSourceState>;
}

const IDLE: SaveCalendarSourceState = { status: "idle" };

export function CalendarSourceForm({ current, options, action }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const choices = [{ id: "none", label: "Not connected" }, ...options];
  const selected = state.status === "saved" ? state.source : current;

  return (
    <form action={formAction} className="space-y-4">
      <fieldset role="radiogroup" aria-labelledby="calendar-source-legend" className="space-y-2">
        <legend id="calendar-source-legend" className="mb-2 font-medium">
          Calendar source
        </legend>
        {choices.map((choice) => (
          <label key={choice.id} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="source"
              value={choice.id}
              defaultChecked={choice.id === selected}
            />
            {choice.label}
          </label>
        ))}
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        Save
      </button>

      {state.status === "saved" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          Saved.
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
