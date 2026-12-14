"use server";

import type { DecisionState } from "@/components/queue-list";
import { getCurrentOwnerId } from "@/server/auth";
import {
  approveSuggestion,
  CalendarNotConnectedError,
  rejectSuggestion,
} from "@/server/services/approval";

const GENERIC_ERROR = "That suggestion can't be changed. Refresh and try again.";
const NOT_CONNECTED = "Choose a calendar source in Settings first, so the time can be checked.";

type Decide = (owner: string, suggestionId: unknown, now: Date) => Promise<{ status: string }>;

async function run(name: string, decide: Decide, suggestionId: unknown): Promise<DecisionState> {
  // Outside the try: a missing sign-in still throws UnauthorizedError.
  const owner = await getCurrentOwnerId();
  try {
    const result = await decide(owner, suggestionId, new Date());
    return result.status === "conflict" ? { status: "conflict" } : { status: "ok" };
  } catch (error) {
    if (error instanceof CalendarNotConnectedError) {
      return { status: "error", message: NOT_CONNECTED };
    }
    // One message for every other failure, and only the error's class in the log.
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
