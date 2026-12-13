"use server";

import type { PlanWeekState } from "@/components/plan-week-form";
import { getCurrentOwnerId } from "@/server/auth";
import { planWeek } from "@/server/services/planner";

const GENERIC_ERROR = "Planning failed. Try again later.";

/**
 * Plans the session owner's next 7 days. It takes no input at all, so no form
 * field can choose the owner or anything else.
 */
export async function planMyWeek(): Promise<PlanWeekState> {
  const owner = await getCurrentOwnerId();
  const result = await planWeek(owner, new Date());
  if (result.status === "error") return { status: "error", message: GENERIC_ERROR };
  if (result.status === "not_connected") return { status: "not_connected" };
  return {
    status: "planned",
    saved: result.saved,
    noFreeTime: result.noFreeTime.map((goal) => ({
      title: goal.title,
      targetDate: goal.targetDate.toISOString().slice(0, 10),
    })),
  };
}
