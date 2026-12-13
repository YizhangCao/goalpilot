"use server";

import { getCurrentOwnerId } from "@/server/auth";
import { planWeek } from "@/server/services/planner";
import type { PlanWeekState } from "./plan-week-state";

const GENERIC_ERROR = "Planning failed. Try again later.";

/** Plans the session owner's next 7 days. Nothing is read from the form. */
export async function planMyWeek(_prev: PlanWeekState, _data: FormData): Promise<PlanWeekState> {
  const owner = await getCurrentOwnerId();
  const result = await planWeek(owner, new Date());
  if (result.status === "error") return { status: "error", message: GENERIC_ERROR };
  return { status: "planned", saved: result.saved };
}
