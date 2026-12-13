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

const STATUS_LABELS: Record<QueueStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  executed: "Added to calendar",
  conflict: "Conflict: this time is no longer free",
};

function formatDecidedAt(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function QueueList({ pending, decided, timeZone }: QueueListProps) {
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="queue-pending">
        <h2 id="queue-pending" className="mb-2 text-lg font-medium">
          Pending
        </h2>
        {pending.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing is waiting for approval.</p>
        ) : (
          <ul
            aria-label="Pending suggestions"
            className="divide-y divide-zinc-200 dark:divide-zinc-800"
          >
            {pending.map((item) => (
              <li key={item.id} className="py-4">
                <h3 className="font-medium break-words">{item.goalTitle}</h3>
                <p className="text-sm">{formatRange(item, timeZone)}</p>
                <p className="text-sm text-zinc-500">{item.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {decided.length > 0 && (
        <section aria-labelledby="queue-decided">
          <h2 id="queue-decided" className="mb-2 text-lg font-medium">
            Decided
          </h2>
          <ul
            aria-label="Decided suggestions"
            className="divide-y divide-zinc-200 dark:divide-zinc-800"
          >
            {decided.map((item) => (
              <li key={item.id} className="py-3">
                <h3 className="font-medium break-words">{item.goalTitle}</h3>
                <p className="text-sm">{formatRange(item, timeZone)}</p>
                <p className="text-sm">
                  <span className={item.status === "conflict" ? "text-amber-700" : undefined}>
                    {STATUS_LABELS[item.status]}
                  </span>
                  {item.decidedAt && (
                    <span className="text-zinc-500">
                      {" "}
                      · Decided {formatDecidedAt(item.decidedAt, timeZone)}
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
