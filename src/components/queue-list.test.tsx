import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "../../test/router-mock";
import { QueueList, type DecisionState, type QueueItemView } from "./queue-list";

const TIME_ZONE = "America/Los_Angeles";

const pending: QueueItemView[] = [
  {
    id: "cjld2cjxh0000qzrmn831i7rn",
    goalTitle: "Job applications",
    start: "2026-12-15T17:00:00.000Z",
    end: "2026-12-15T18:00:00.000Z",
    reason: "Free 3-hour window, deadline in 16 days, 100% left",
    status: "pending",
    decidedAt: null,
  },
  {
    id: "cjld2cjxh0001qzrmn831i7rn",
    goalTitle: "<b>Thesis</b>",
    start: "2026-12-16T21:00:00.000Z",
    end: "2026-12-16T22:00:00.000Z",
    reason: "Free 1-hour window, deadline in 17 days, 100% left",
    status: "pending",
    decidedAt: null,
  },
];

/** Text with every kind of space (Intl uses narrow and thin ones) as a plain space. */
const text = (element: HTMLElement) => element.textContent?.replace(/\s+/g, " ") ?? "";

function setup(props: Partial<Parameters<typeof QueueList>[0]> = {}) {
  const approve = vi.fn(async (): Promise<DecisionState> => ({ status: "ok" }));
  const reject = vi.fn(async (): Promise<DecisionState> => ({ status: "ok" }));
  render(
    <QueueList
      pending={pending}
      decided={[]}
      timeZone={TIME_ZONE}
      approve={approve}
      reject={reject}
      {...props}
    />,
  );
  return { approve, reject };
}

beforeEach(() => refresh.mockClear());

describe("QueueList: pending suggestions", () => {
  it("lists each pending item's goal title, proposed time and reason in the order given", () => {
    setup();

    const list = screen.getByRole("list", { name: "Pending suggestions" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(text(items[0])).toContain("Job applications");
    expect(text(items[0])).toContain("Tue, Dec 15, 9:00 – 10:00 AM");
    expect(text(items[0])).toContain("Free 3-hour window, deadline in 16 days, 100% left");
    expect(text(items[1])).toContain("Wed, Dec 16, 1:00 – 2:00 PM");
  });

  it("renders goal titles as plain text", () => {
    setup();
    expect(screen.getByText("<b>Thesis</b>")).toBeTruthy();
  });

  it("says so when nothing is pending", () => {
    setup({ pending: [] });
    expect(screen.getByText("Nothing is waiting for approval.")).toBeTruthy();
  });
});
