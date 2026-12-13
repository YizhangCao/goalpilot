"use client";

import { useRouter } from "next/navigation";
import { useActionState, useId, useRef } from "react";

/** The owner's last import as the settings page passes it to the client. Times are ISO strings. */
export interface IcsImportView {
  importedAt: string;
  coversUntil: string;
  events: number;
}

/** What the upload action returns. Messages are fixed text, never text from the file. */
export type UploadIcsState =
  | { status: "idle" }
  | { status: "imported"; events: number; coversUntil: string }
  | { status: "error"; message: string };

interface Props {
  current: IcsImportView | null;
  timeZone: string;
  /** The server's upload limit, checked here too so a larger file is never sent. */
  maxBytes: number;
  tooLargeMessage: string;
  action: (prev: UploadIcsState, data: FormData) => Promise<UploadIcsState>;
}

const IDLE: UploadIcsState = { status: "idle" };

function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

function busyTimes(count: number): string {
  return `${count} busy ${count === 1 ? "time" : "times"}`;
}

export function IcsUploadForm({ current, timeZone, maxBytes, tooLargeMessage, action }: Props) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState<UploadIcsState, FormData>(async (prev) => {
    const file = input.current?.files?.[0];
    if (file && file.size > maxBytes) return { status: "error", message: tooLargeMessage };
    // Send the chosen file and nothing else. With no file, the server
    // answers "Choose an .ics calendar file."
    const data = new FormData();
    if (file) data.set("file", file);
    const next = await action(prev, data);
    if (next.status === "imported") router.refresh();
    return next;
  }, IDLE);

  return (
    <form action={formAction} aria-labelledby={`${id}-heading`} className="space-y-4">
      <h2 id={`${id}-heading`} className="font-medium">
        Upload a calendar file
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Export your calendar as an .ics file and upload it here. Only the start and end of each
        event in the next 31 days are kept.
      </p>
      <div>
        <label htmlFor={`${id}-file`} className="mb-1 block text-sm">
          Calendar file (.ics, up to 1 MB)
        </label>
        <input
          ref={input}
          id={`${id}-file`}
          type="file"
          name="file"
          accept=".ics,text/calendar"
          className="block text-sm"
        />
      </div>
      <p className="text-sm">
        {current
          ? `Last import: ${formatTime(current.importedAt, timeZone)}, ${busyTimes(current.events)}, covering until ${formatTime(current.coversUntil, timeZone)}. Upload the file again before then to keep planning.`
          : "No calendar file imported yet."}
      </p>

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        Import
      </button>

      {state.status === "imported" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {`Imported ${busyTimes(state.events)}, covering until ${formatTime(state.coversUntil, timeZone)}.`}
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
