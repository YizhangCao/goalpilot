import { z } from "zod";

const dateTime = z.string().transform((value) => new Date(value));

/**
 * A time-block suggestion as produced by the agent. Model output is untrusted:
 * it is parsed into exactly these fields before anything is saved.
 */
export const agentSuggestionSchema = z.object({
  goalId: z.string(),
  start: dateTime,
  end: dateTime,
  reason: z.string(),
});

export type AgentSuggestionInput = z.input<typeof agentSuggestionSchema>;
export type AgentSuggestion = z.output<typeof agentSuggestionSchema>;
