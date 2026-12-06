import { z } from "zod";

// ISO datetime with a UTC offset ("Z" or "+hh:mm"); date-only and offset-less values are rejected.
const dateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

/**
 * A time-block suggestion as produced by the agent. Model output is untrusted:
 * it is parsed into exactly these fields before anything is saved.
 */
export const agentSuggestionSchema = z
  .object({
    goalId: z.cuid(),
    start: dateTime,
    end: dateTime,
    reason: z.string().trim().min(1, "Reason is required").max(280),
  })
  .refine((value) => value.start < value.end, {
    message: "start must be before end",
    path: ["end"],
  });

export type AgentSuggestionInput = z.input<typeof agentSuggestionSchema>;
export type AgentSuggestion = z.output<typeof agentSuggestionSchema>;

/** The parts of the session user's goals needed to check a suggestion. */
export interface OwnGoal {
  id: string;
  targetDate: Date;
}

export type SuggestionCheckError = "unknown_goal" | "after_target_date";

export type SuggestionCheckResult =
  { success: true; data: AgentSuggestion } | { success: false; error: SuggestionCheckError };

/**
 * Re-checks a parsed suggestion against the session user's own goals.
 * The model's goalId is never trusted on its own.
 */
export function checkSuggestionAgainstGoals(
  suggestion: AgentSuggestion,
  goals: readonly OwnGoal[],
): SuggestionCheckResult {
  const goal = goals.find((candidate) => candidate.id === suggestion.goalId);
  if (!goal) return { success: false, error: "unknown_goal" };
  // A block may end exactly at the target date, but not after it.
  if (suggestion.end > goal.targetDate) return { success: false, error: "after_target_date" };
  return { success: true, data: suggestion };
}
