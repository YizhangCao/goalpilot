/** What the "Plan my week" form shows after the server action runs. */
export type PlanWeekState =
  { status: "idle" } | { status: "planned"; saved: number } | { status: "error"; message: string };
