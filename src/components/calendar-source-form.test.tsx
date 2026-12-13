import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CalendarSourceForm, type SaveCalendarSourceState } from "./calendar-source-form";

const OPTIONS = [{ id: "demo", label: "Demo calendar" }] as const;

function setup(current: "none" | "demo" = "none") {
  const action = vi.fn(
    async (_prev: SaveCalendarSourceState, data: FormData): Promise<SaveCalendarSourceState> => ({
      status: "saved",
      source: String(data.get("source")) as "none" | "demo",
    }),
  );
  render(<CalendarSourceForm current={current} options={OPTIONS} action={action} />);
  return { action, user: userEvent.setup() };
}

describe("CalendarSourceForm", () => {
  it("offers Not connected and Demo calendar, with the current choice selected", () => {
    setup("demo");
    const group = screen.getByRole("radiogroup", { name: "Calendar source" });
    expect(group).toBeTruthy();
    expect((screen.getByRole("radio", { name: "Not connected" }) as HTMLInputElement).checked).toBe(
      false,
    );
    expect((screen.getByRole("radio", { name: "Demo calendar" }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("the user can choose Demo calendar and save it", async () => {
    const { action, user } = setup("none");

    await user.click(screen.getByRole("radio", { name: "Demo calendar" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Saved.");
    expect(action).toHaveBeenCalledOnce();
    const data = action.mock.calls[0][1];
    expect(data.get("source")).toBe("demo");
    expect([...data.keys()]).toEqual(["source"]);
  });

  it("shows the action's error message", async () => {
    const action = vi.fn(async (): Promise<SaveCalendarSourceState> => ({
      status: "error",
      message: "Choose a calendar source.",
    }));
    render(<CalendarSourceForm current="none" options={OPTIONS} action={action} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Choose a calendar source.",
    );
  });
});
