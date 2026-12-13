"use server";

import { getCurrentOwnerId } from "@/server/auth";
import { planWeek } from "@/server/services/planner";
import type { PlanWeekState } from "./plan-week-state";

const GENERIC_ERROR = "Planning failed. Try again later.";

/**
 * Plans the session owner's next 7 days. It takes no input at all, so no form
 * field can choose the owner or anything else.
 */
export async function planMyWeek(): Promise<PlanWeekState> {
  const owner = await getCurrentOwnerId();
  const result = await planWeek(owner, new Date());
  if (result.status === "error") return { status: "error", message: GENERIC_ERROR };
  return { status: "planned", saved: result.saved };
}
