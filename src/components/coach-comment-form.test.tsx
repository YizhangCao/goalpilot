import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { mockFetch, refresh } from "../../test/router-mock";
import { CoachCommentForm } from "./coach-comment-form";

beforeEach(() => refresh.mockClear());

const renderForm = () => render(<CoachCommentForm goalId="g1" goalTitle="Apply to jobs" />);

describe("CoachCommentForm (#30)", () => {
  it("names the form, the comment box and the button after the goal", () => {
    renderForm();

    expect(screen.getByRole("form", { name: "Comment on Apply to jobs" })).toBeInTheDocument();
    const box = screen.getByRole("textbox", { name: "Comment on Apply to jobs" });
    expect(box.getAttribute("maxlength")).toBe("1000");
    expect(
      screen.getByRole("button", { name: "Add comment on Apply to jobs" }),
    ).toBeInTheDocument();
  });

  it("posts the comment, clears the box and refreshes the page", async () => {
    const fetchMock = mockFetch(201, { id: "c1", goalId: "g1", body: "Nice", createdAt: "x" });
    const user = userEvent.setup();
    renderForm();

    const box = screen.getByRole("textbox", { name: "Comment on Apply to jobs" });
    await user.type(box, "Nice");
    await user.click(screen.getByRole("button", { name: "Add comment on Apply to jobs" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith("/api/goals/g1/comments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "Nice" }),
    });
    expect(box).toHaveProperty("value", "");
  });

  it("shows the field message from a 400 and marks the box invalid", async () => {
    mockFetch(400, { error: "Invalid input", fields: { body: ["Comment can't be empty"] } });
    renderForm();

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Add comment on Apply to jobs" }));

    const message = await screen.findByText("Comment can't be empty");
    const box = screen.getByRole("textbox", { name: "Comment on Apply to jobs" });
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.getAttribute("aria-describedby")).toBe(message.id);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows a plain error when the comment can't be added", async () => {
    mockFetch(404, { error: "Goal not found" });
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole("textbox", { name: "Comment on Apply to jobs" }), "Hi");
    await user.click(screen.getByRole("button", { name: "Add comment on Apply to jobs" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Could not add the comment");
    expect(refresh).not.toHaveBeenCalled();
  });
});
