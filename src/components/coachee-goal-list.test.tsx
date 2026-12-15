import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CoacheeGoalList } from "./coachee-goal-list";

describe("CoacheeGoalList", () => {
  it("shows each goal's title, target date and progress, with no controls", () => {
    render(
      <CoacheeGoalList
        goals={[
          {
            id: "g1",
            title: "Apply to jobs",
            targetDate: "2026-12-20",
            progress: 40,
            status: "in_progress",
          },
        ]}
      />,
    );

    const item = within(screen.getByRole("list", { name: "Goals" })).getByRole("listitem");
    expect(item).toHaveTextContent("Apply to jobs");
    expect(item).toHaveTextContent("Dec 20, 2026");
    expect(item).toHaveTextContent("40%");
    expect(item).toHaveTextContent("In progress");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says so when the user has no goals", () => {
    render(<CoacheeGoalList goals={[]} />);
    expect(screen.getByText("No goals yet.")).toBeInTheDocument();
  });
});
