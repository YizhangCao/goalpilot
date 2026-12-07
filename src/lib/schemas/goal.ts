import { z } from "zod";

export const GOAL_STATUSES = ["not_started", "in_progress", "done"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

// Every message below is shown to users as is, so none may fall back to zod's defaults.
const title = z
  .string({ error: "Title is required" })
  .trim()
  .min(1, "Title is required")
  .max(200, "Title must be 200 characters or fewer");

// Accepts a Date, an ISO date ("2026-12-15") or an ISO datetime with offset.
// No coercion: null, numbers and free-form strings are rejected.
const targetDate = z
  .union([z.date(), z.iso.date(), z.iso.datetime({ offset: true })], {
    error: (issue) =>
      issue.input === undefined || issue.input === ""
        ? "Target date is required"
        : "Target date must be a valid date",
  })
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .pipe(z.date({ error: "Target date must be a valid date" }));

// Blank descriptions are stored as null.
const description = z
  .string({ error: "Description must be text" })
  .trim()
  .max(2000, "Description must be 2000 characters or fewer")
  .transform((value) => (value === "" ? null : value))
  .nullable();

const progressRange = "Progress must be between 0 and 100";
const progress = z
  .number({ error: "Progress must be a number" })
  .int("Progress must be a whole number")
  .min(0, progressRange)
  .max(100, progressRange);
const status = z.enum(GOAL_STATUSES, {
  error: "Status must be not started, in progress or done",
});

/** Input for creating a goal. Unknown keys (e.g. ownerId) are stripped. */
export const goalCreateSchema = z.object({
  title,
  targetDate,
  description: description.optional(),
  progress: progress.optional(),
  status: status.optional(),
});

/** Partial update; at least one known field must be present. */
export const goalUpdateSchema = goalCreateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update" });

export const goalIdSchema = z.cuid();

export type GoalCreateInput = z.input<typeof goalCreateSchema>;
export type GoalCreate = z.output<typeof goalCreateSchema>;
export type GoalUpdateInput = z.input<typeof goalUpdateSchema>;
export type GoalUpdate = z.output<typeof goalUpdateSchema>;
