"use server";

import type { DecisionState } from "@/components/queue-list";
import { getCurrentOwnerId } from "@/server/auth";
import { approveSuggestion, rejectSuggestion } from "@/server/services/approval";

const GENERIC_ERROR = "That suggestion can't be changed. Refresh and try again.";

type Decide = (owner: string, suggestionId: unknown, now: Date) => Promise<unknown>;

async function run(name: string, decide: Decide, suggestionId: unknown): Promise<DecisionState> {
  // Outside the try: a missing sign-in still throws UnauthorizedError.
  const owner = await getCurrentOwnerId();
  try {
    await decide(owner, suggestionId, new Date());
    return { status: "ok" };
  } catch (error) {
    // One message for every failure, and only the error's class in the log.
    console.error(`${name} failed`, { error: error instanceof Error ? error.name : "unknown" });
    return { status: "error", message: GENERIC_ERROR };
  }
}

/** Approves one of the session owner's pending suggestions. The ID is untrusted input. */
export async function approveSuggestionAction(suggestionId: string): Promise<DecisionState> {
  return run("approveSuggestionAction", approveSuggestion, suggestionId);
}

/** Rejects one of the session owner's pending suggestions. The ID is untrusted input. */
export async function rejectSuggestionAction(suggestionId: string): Promise<DecisionState> {
  return run("rejectSuggestionAction", rejectSuggestion, suggestionId);
}
