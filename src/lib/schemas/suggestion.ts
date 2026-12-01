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
  .refine((value) => value.start < value.end, { message: "start must be before end", path: ["end"] });

export type AgentSuggestionInput = z.input<typeof agentSuggestionSchema>;
export type AgentSuggestion = z.output<typeof agentSuggestionSchema>;
