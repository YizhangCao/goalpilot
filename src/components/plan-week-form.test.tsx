import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PlanWeekForm, type PlanWeekState } from "./plan-week-form";

function setup(result: PlanWeekState) {
  const action = vi.fn(async (): Promise<PlanWeekState> => result);
  render(<PlanWeekForm action={action} />);
  return { action, user: userEvent.setup() };
}

describe("PlanWeekForm", () => {
  it("shows how many suggestions were saved, and No free time before <date> for each goal with none", async () => {
    const { action, user } = setup({
      status: "planned",
      saved: 2,
      noFreeTime: [
        { goalId: "goal-1", title: "Cover letter", targetDate: "2026-12-12" },
        { goalId: "goal-2", title: "Lab report", targetDate: "2026-12-03" },
      ],
    });

    await user.click(screen.getByRole("button", { name: "Plan my week" }));

    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "Saved 2 suggestions to the approval queue.",
    );
    const list = screen.getByRole("list", { name: "Goals with no free time" });
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "Cover letter: No free time before Dec 12",
      "Lab report: No free time before Dec 3",
    ]);
    expect(action).toHaveBeenCalledOnce();
  });

  it("lists two goals with the same title and target date separately, keyed by goal ID", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = setup({
      status: "planned",
      saved: 0,
      noFreeTime: [
        { goalId: "goal-1", title: "Essay", targetDate: "2026-12-12" },
        { goalId: "goal-2", title: "Essay", targetDate: "2026-12-12" },
      ],
    });

    await user.click(screen.getByRole("button", { name: "Plan my week" }));

    const list = await screen.findByRole("list", { name: "Goals with no free time" });
    expect(list.querySelectorAll("li")).toHaveLength(2);
    // React reports colliding list keys through console.error.
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("says when one suggestion was saved and shows no list when every goal had free time", async () => {
    const { user } = setup({ status: "planned", saved: 1, noFreeTime: [] });

    await user.click(screen.getByRole("button", { name: "Plan my week" }));

    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "Saved 1 suggestion to the approval queue.",
    );
    expect(screen.queryByRole("list", { name: "Goals with no free time" })).toBeNull();
  });

  it("with no calendar source, asks the user to choose one, with a link to Settings", async () => {
    const { user } = setup({ status: "not_connected" });

    await user.click(screen.getByRole("button", { name: "Plan my week" }));

    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "Choose a calendar source in Settings first, then plan your week.",
    );
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
  });

  it("shows the error message as an alert", async () => {
    const { user } = setup({ status: "error", message: "Planning failed. Try again later." });

    await user.click(screen.getByRole("button", { name: "Plan my week" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Planning failed. Try again later.",
    );
  });
});
