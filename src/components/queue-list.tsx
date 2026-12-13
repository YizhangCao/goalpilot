"use client";

export type QueueStatus = "pending" | "approved" | "rejected" | "executed" | "conflict";

/** One suggestion as the queue page passes it to the client. Times are ISO strings. */
export interface QueueItemView {
  id: string;
  goalTitle: string;
  start: string;
  end: string;
  reason: string;
  status: QueueStatus;
  decidedAt: string | null;
}

/** What an approve or reject action returns. */
export type DecisionState =
  { status: "ok" } | { status: "conflict" } | { status: "error"; message: string };

type QueueListProps = {
  pending: QueueItemView[];
  decided: QueueItemView[];
  timeZone: string;
  approve: (id: string) => Promise<DecisionState>;
  reject: (id: string) => Promise<DecisionState>;
};

function formatRange(item: QueueItemView, timeZone: string): string {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return format.formatRange(new Date(item.start), new Date(item.end));
}

export function QueueList({ pending, timeZone }: QueueListProps) {
  if (pending.length === 0) {
    return <p className="text-sm text-zinc-500">Nothing is waiting for approval.</p>;
  }
  return (
    <ul aria-label="Pending suggestions" className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {pending.map((item) => (
        <li key={item.id} className="py-4">
          <h3 className="font-medium break-words">{item.goalTitle}</h3>
          <p className="text-sm">{formatRange(item, timeZone)}</p>
          <p className="text-sm text-zinc-500">{item.reason}</p>
        </li>
      ))}
    </ul>
  );
}
