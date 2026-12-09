import Link from "next/link";
import type { AuditEventType } from "@/lib/schemas/audit";

/** An audit entry as the page hands it to the list (plain, serializable). */
export type AuditEntryView = {
  id: string;
  type: AuditEventType;
  /** ISO timestamp */
  createdAt: string;
  summary: unknown;
};

const TYPE_LABELS: Record<AuditEventType, string> = {
  read: "Read",
  suggestion: "Suggestion",
  decision: "Decision",
  write: "Write",
};

const FILTERS: { label: string; type: AuditEventType | null }[] = [
  { label: "All", type: null },
  ...(Object.keys(TYPE_LABELS) as AuditEventType[]).map((type) => ({
    label: TYPE_LABELS[type],
    type,
  })),
];

const timeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function isRange(value: unknown): value is { start: string; end: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { start?: unknown }).start === "string" &&
    typeof (value as { end?: unknown }).end === "string"
  );
}

function formatValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (isRange(value)) return `${value.start} – ${value.end}`;
  return JSON.stringify(value);
}

/** Summary fields as label/value text pairs. Rendered as text, never as HTML. */
function summaryFields(summary: unknown): [string, string][] {
  if (typeof summary !== "object" || summary === null) return [];
  return Object.entries(summary).map(([key, value]) => [key, formatValue(value)]);
}

export function AuditList({
  entries,
  type,
}: {
  entries: AuditEntryView[];
  type: AuditEventType | null;
}) {
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Filter by type">
        <ul className="flex flex-wrap gap-2">
          {FILTERS.map((filter) => {
            const current = filter.type === type;
            return (
              <li key={filter.label}>
                <Link
                  href={filter.type ? `/audit?type=${filter.type}` : "/audit"}
                  aria-current={current ? "page" : undefined}
                  className={`rounded-md border px-3 py-1.5 text-sm ${
                    current
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {filter.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {entries.length === 0 ? (
        <p className="text-sm text-zinc-500">No audit entries yet.</p>
      ) : (
        <ul aria-label="Audit log" className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {entries.map((entry) => (
            <li key={entry.id} className="py-3">
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{TYPE_LABELS[entry.type]}</span>
                <time dateTime={entry.createdAt} className="text-sm text-zinc-500">
                  {timeFormat.format(new Date(entry.createdAt))} UTC
                </time>
              </p>
              <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-3 text-sm">
                {summaryFields(entry.summary).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-zinc-500">{label}</dt>
                    <dd className="break-all">{value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
