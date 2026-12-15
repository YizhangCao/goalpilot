import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "../../test/router-mock";
import { IcsUploadForm, type IcsImportView, type UploadIcsState } from "./ics-upload-form";

const TIME_ZONE = "America/Los_Angeles";
const MAX_BYTES = 64;
const TOO_LARGE = "The file is larger than 1 MB.";
const CURRENT: IcsImportView = {
  importedAt: "2026-12-14T16:00:00.000Z",
  coversUntil: "2027-01-14T16:00:00.000Z",
  events: 12,
};

type Action = (prev: UploadIcsState, data: FormData) => Promise<UploadIcsState>;

function setup(action: Action, current: IcsImportView | null = null) {
  render(
    <IcsUploadForm
      current={current}
      timeZone={TIME_ZONE}
      maxBytes={MAX_BYTES}
      tooLargeMessage={TOO_LARGE}
      action={action}
    />,
  );
  const form = screen.getByRole("form", { name: "Upload a calendar file" });
  return { form, user: userEvent.setup() };
}

function icsFile(text = "BEGIN:VCALENDAR", name = "calendar.ics"): File {
  return new File([text], name, { type: "text/calendar" });
}

beforeEach(() => {
  refresh.mockClear();
});

describe("IcsUploadForm", () => {
  it("has a file input for .ics files and an Import button", () => {
    setup(vi.fn());

    const input = screen.getByLabelText(/Calendar file/) as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.accept).toBe(".ics,text/calendar");
    expect(screen.getByRole("button", { name: "Import" })).toBeTruthy();
  });

  it("says no file has been imported yet", () => {
    setup(vi.fn());

    expect(screen.getByText("No calendar file imported yet.")).toBeTruthy();
  });

  it("shows the last import: when, how many busy times and until when, with the time zone", () => {
    setup(vi.fn(), CURRENT);

    expect(
      screen.getByText(
        "Last import: Dec 14, 2026, 8:00 AM PST, 12 busy times, covering until Jan 14, 2027, 8:00 AM PST. Upload the file again before then to keep planning.",
      ),
    ).toBeTruthy();
  });

  it("uploads only the chosen file, announces the result and refreshes the page", async () => {
    const action = vi.fn<Action>(async () => ({
      status: "imported",
      events: 1,
      coversUntil: "2027-01-14T16:00:00.000Z",
    }));
    const { user } = setup(action);
    const file = icsFile();

    await user.upload(screen.getByLabelText(/Calendar file/), file);
    await user.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "Imported 1 busy time, covering until Jan 14, 2027, 8:00 AM PST.",
    );
    expect(action).toHaveBeenCalledOnce();
    const data = action.mock.calls[0][1];
    expect([...data.keys()]).toEqual(["file"]);
    expect((data.get("file") as File).name).toBe("calendar.ics");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refuses a file over the size limit in the browser, without sending it", async () => {
    const action = vi.fn<Action>();
    const { user } = setup(action);

    await user.upload(screen.getByLabelText(/Calendar file/), icsFile("x".repeat(MAX_BYTES + 1)));
    await user.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByRole("alert")).toHaveProperty("textContent", TOO_LARGE);
    expect(action).not.toHaveBeenCalled();
  });

  it("shows the action's error as an alert and doesn't refresh", async () => {
    const action = vi.fn<Action>(async () => ({
      status: "error",
      message: "The file isn't a valid calendar file.",
    }));
    const { user } = setup(action);

    await user.upload(screen.getByLabelText(/Calendar file/), icsFile());
    await user.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "The file isn't a valid calendar file.",
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});
