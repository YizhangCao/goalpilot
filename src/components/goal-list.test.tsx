import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockFetch, refresh } from "../../test/router-mock";
import { GoalForm } from "./goal-form";
import { GoalList } from "./goal-list";
import type { GoalView } from "./goal-view";

const goals: GoalView[] = [
  {
    id: "cjld2cjxh0000qzrmn831i7rn",
    title: "Finish thesis",
    description: "Chapter 3",
    targetDate: "2026-12-01",
    progress: 40,
    status: "in_progress",
  },
  {
    id: "cjld2cjxh0001qzrmn831i7rn",
    title: "<b>Not HTML</b>",
    description: null,
    targetDate: "2027-01-10",
    progress: 0,
    status: "not_started",
  },
];

const item = (title: string) =>
  screen.getAllByRole("listitem").find((li) => li.textContent?.includes(title))!;

beforeEach(() => refresh.mockClear());

describe("GoalList", () => {
  it("renders each goal's title, due date, status, description and progress", () => {
    render(<GoalList goals={goals} />);

    expect(screen.getByRole("list", { name: "Goals" })).toBeTruthy();
    const thesis = item("Finish thesis");
    expect(thesis.textContent).toContain("Due Dec 1, 2026 · In progress");
    expect(thesis.textContent).toContain("Chapter 3");
    expect(thesis.textContent).toContain("40%");
    expect(within(thesis).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
  });

  it("renders titles as plain text", () => {
    render(<GoalList goals={goals} />);
    expect(screen.getByText("<b>Not HTML</b>")).toBeTruthy();
  });

  it("switches a row into an edit form and back", async () => {
    const user = userEvent.setup();
    render(<GoalList goals={goals} />);

    await user.click(within(item("Finish thesis")).getByRole("button", { name: "Edit" }));
    const form = screen.getByRole("form", { name: "Edit goal" });
    expect(within(form).getByLabelText("Title")).toHaveProperty("value", "Finish thesis");

    await user.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "Edit goal" })).toBeNull();
  });

  it.each(["click", "Enter"])(
    "moves focus to the Title field when the edit form opens (%s on Edit)",
    async (how) => {
      const user = userEvent.setup();
      render(<GoalList goals={goals} />);

      const edit = within(item("Finish thesis")).getByRole("button", { name: "Edit" });
      if (how === "click") {
        await user.click(edit);
      } else {
        edit.focus();
        await user.keyboard("{Enter}");
      }

      const form = screen.getByRole("form", { name: "Edit goal" });
      expect(within(form).getByLabelText("Title")).toHaveFocus();
    },
  );

  it("moves focus to the goal's Edit button after a successful Save", async () => {
    mockFetch(200, { ...goals[0], progress: 50 });
    const user = userEvent.setup();
    render(<GoalList goals={goals} />);

    await user.click(within(item("Finish thesis")).getByRole("button", { name: "Edit" }));
    const form = screen.getByRole("form", { name: "Edit goal" });
    await user.click(within(form).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.queryByRole("form", { name: "Edit goal" })).toBeNull();
    expect(within(item("Finish thesis")).getByRole("button", { name: "Edit" })).toHaveFocus();
  });

  it("moves focus to the goal's Edit button after Cancel", async () => {
    const user = userEvent.setup();
    render(<GoalList goals={goals} />);

    await user.click(within(item("Finish thesis")).getByRole("button", { name: "Edit" }));
    const form = screen.getByRole("form", { name: "Edit goal" });
    await user.click(within(form).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("form", { name: "Edit goal" })).toBeNull();
    expect(within(item("Finish thesis")).getByRole("button", { name: "Edit" })).toHaveFocus();
  });

  it("does nothing when the delete confirmation is dismissed", async () => {
    const fetchMock = mockFetch(204);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<GoalList goals={goals} />);

    await userEvent
      .setup()
      .click(within(item("Finish thesis")).getByRole("button", { name: "Delete" }));

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('"Finish thesis"'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves focus on Delete when the delete confirmation is dismissed", async () => {
    mockFetch(204);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<GoalList goals={goals} />);

    const del = within(item("Finish thesis")).getByRole("button", { name: "Delete" });
    await userEvent.setup().click(del);

    expect(del).toHaveFocus();
  });

  it.each([204, 404])("DELETEs after confirming and refreshes (status %i)", async (status) => {
    const fetchMock = mockFetch(status);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<GoalList goals={goals} />);

    await userEvent
      .setup()
      .click(within(item("Finish thesis")).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(`/api/goals/${goals[0].id}`, { method: "DELETE" });
  });

  describe("focus after a confirmed delete", () => {
    async function deleteGoal(list: GoalView[], title: string) {
      mockFetch(204);
      vi.spyOn(window, "confirm").mockReturnValue(true);
      render(
        <>
          <GoalForm mode="create" />
          <GoalList goals={list} />
        </>,
      );
      await userEvent.setup().click(within(item(title)).getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    }

    it("moves to the next goal's Edit button", async () => {
      await deleteGoal(goals, "Finish thesis");
      expect(within(item("<b>Not HTML</b>")).getByRole("button", { name: "Edit" })).toHaveFocus();
    });

    it("moves to the previous goal's Edit button when the last goal is deleted", async () => {
      await deleteGoal(goals, "<b>Not HTML</b>");
      expect(within(item("Finish thesis")).getByRole("button", { name: "Edit" })).toHaveFocus();
    });

    it("moves to the New goal Title field when the list becomes empty", async () => {
      await deleteGoal([goals[0]], "Finish thesis");
      const newGoal = screen.getByRole("form", { name: "New goal" });
      expect(within(newGoal).getByLabelText("Title")).toHaveFocus();
    });
  });

  it("shows an error when the delete fails", async () => {
    mockFetch(500, { error: "Something went wrong" });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<GoalList goals={goals} />);

    await userEvent
      .setup()
      .click(within(item("Finish thesis")).getByRole("button", { name: "Delete" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Could not delete the goal");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("GoalList comments (#30)", () => {
  const comments = {
    [goals[0].id]: [
      {
        id: "c1",
        body: "Keep going",
        createdAt: "2026-12-13T09:00:00.000Z",
        authorName: "Carol Coach",
      },
      {
        id: "c2",
        body: "<i>Nice</i>\nsecond line",
        createdAt: "2026-12-14T09:00:00.000Z",
        authorName: "Erin",
      },
    ],
  };

  it("shows the comments on a goal in the order given, with author and date, as plain text", () => {
    render(<GoalList goals={goals} comments={comments} />);

    const list = screen.getByRole("list", { name: "Comments on Finish thesis" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.querySelector("p")?.textContent)).toEqual([
      "Keep going",
      "<i>Nice</i>\nsecond line",
    ]);
    expect(items[0]).toHaveTextContent("Carol Coach · Dec 13, 2026");
    expect(items[1]).toHaveTextContent("Erin · Dec 14, 2026");
    expect(list.querySelector("i")).toBeNull();
  });

  it("shows no comment list for a goal without comments", () => {
    render(<GoalList goals={goals} comments={comments} />);

    expect(screen.queryByRole("list", { name: "Comments on <b>Not HTML</b>" })).toBeNull();
  });

  it("keeps showing a goal's comments while it is being edited", async () => {
    render(<GoalList goals={goals} comments={comments} />);

    await userEvent
      .setup()
      .click(within(item("Finish thesis")).getByRole("button", { name: "Edit" }));

    expect(screen.getByRole("list", { name: "Comments on Finish thesis" })).toBeInTheDocument();
  });
});
