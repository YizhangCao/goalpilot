import type { GoalStatus } from "@/lib/schemas/goal";

/** A goal as the client components see it (plain, serializable). */
export type GoalView = {
  id: string;
  title: string;
  description: string | null;
  /** YYYY-MM-DD (UTC) */
  targetDate: string;
  progress: number;
  status: GoalStatus;
};

export const STATUS_LABELS: Record<GoalStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  done: "Done",
};

const mediumUtcDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function formatTargetDate(isoDate: string): string {
  return mediumUtcDate.format(new Date(`${isoDate}T00:00:00Z`));
}

/** A coach comment on a goal, as its owner sees it (#30). The body is plain text. */
export type GoalCommentView = {
  id: string;
  body: string;
  /** ISO datetime */
  createdAt: string;
  authorName: string;
};

/** The comment's date in UTC, like target dates, so server and client render the same text. */
export function formatCommentDate(isoDateTime: string): string {
  return mediumUtcDate.format(new Date(isoDateTime));
}
