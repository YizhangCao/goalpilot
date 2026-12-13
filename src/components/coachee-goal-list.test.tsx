import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../test/router-mock";
import { CoacheeGoalList, type CoacheeGoalView } from "./coachee-goal-list";

const apply: CoacheeGoalView = {
  id: "g1",
  title: "Apply to jobs",
  targetDate: "2026-12-20",
  progress: 40,
  status: "in_progress",
};
const thesis: CoacheeGoalView = {
  id: "g2",
  title: "Finish thesis",
  targetDate: "2027-01-10",
  progress: 0,
  status: "not_started",
};

describe("CoacheeGoalList", () => {
  it("shows each goal's title, target date and progress, with no controls that change it", () => {
    render(<CoacheeGoalList goals={[apply]} />);

    const goals = screen.getByRole("list", { name: "Goals" });
    expect(goals).toHaveTextContent("Apply to jobs");
    expect(goals).toHaveTextContent("Dec 20, 2026");
    expect(goals).toHaveTextContent("40%");
    expect(goals).toHaveTextContent("In progress");
    expect(screen.queryByRole("button", { name: /edit|delete|save/i })).toBeNull();
    expect(screen.getAllByRole("textbox").map((box) => box.getAttribute("name"))).toEqual(["body"]);
  });

  it("says so when the user has no goals", () => {
    render(<CoacheeGoalList goals={[]} />);
    expect(screen.getByText("No goals yet.")).toBeInTheDocument();
  });

  it("gives each goal its own comment form (#30)", () => {
    render(<CoacheeGoalList goals={[apply, thesis]} />);

    expect(screen.getByRole("form", { name: "Comment on Apply to jobs" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Comment on Finish thesis" })).toBeInTheDocument();
  });

  it("shows the coach's comments under each goal, in order, as plain text (#30)", () => {
    render(
      <CoacheeGoalList
        goals={[apply, thesis]}
        comments={{
          g1: [
            { id: "c1", body: "<b>First</b>", createdAt: "2026-12-13T09:00:00.000Z" },
            { id: "c2", body: "Second", createdAt: "2026-12-14T09:00:00.000Z" },
          ],
        }}
      />,
    );

    const list = screen.getByRole("list", { name: "Your comments on Apply to jobs" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector("p")?.textContent)).toEqual([
      "<b>First</b>",
      "Second",
    ]);
    expect(items[0]).toHaveTextContent("Dec 13, 2026");
    expect(list.querySelector("b")).toBeNull();
    expect(screen.queryByRole("list", { name: "Your comments on Finish thesis" })).toBeNull();
  });
});
