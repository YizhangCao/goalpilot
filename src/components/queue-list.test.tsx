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

describe("QueueList: decided suggestions", () => {
  const decided: QueueItemView[] = [
    {
      id: "cjld2cjxh0002qzrmn831i7rn",
      goalTitle: "Lab report",
      start: "2026-12-14T21:30:00.000Z",
      end: "2026-12-14T22:30:00.000Z",
      reason: "Free 1-hour window, deadline in 3 days, 50% left",
      status: "conflict",
      decidedAt: "2026-12-13T17:05:00.000Z",
    },
    {
      id: "cjld2cjxh0003qzrmn831i7rn",
      goalTitle: "Cover letter",
      start: "2026-12-14T21:00:00.000Z",
      end: "2026-12-14T22:00:00.000Z",
      reason: "Free 2-hour window, deadline in 2 days, 100% left",
      status: "approved",
      decidedAt: "2026-12-13T16:00:00.000Z",
    },
    {
      id: "cjld2cjxh0004qzrmn831i7rn",
      goalTitle: "Reading",
      start: "2026-12-15T21:00:00.000Z",
      end: "2026-12-15T22:00:00.000Z",
      reason: "Free 4-hour window, deadline in 9 days, 80% left",
      status: "rejected",
      decidedAt: "2026-12-13T15:00:00.000Z",
    },
  ];

  it("shows each decided item's goal, time, final status and decision time in a Decided list", () => {
    setup({ decided });

    const list = screen.getByRole("list", { name: "Decided suggestions" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(text(items[0])).toContain("Lab report");
    expect(text(items[0])).toContain("Mon, Dec 14, 1:30 – 2:30 PM");
    expect(text(items[0])).toContain("Conflict: this time is no longer free");
    expect(text(items[0])).toContain("Decided Dec 13, 9:05 AM");
    expect(text(items[1])).toContain("Approved");
    expect(text(items[2])).toContain("Rejected");
  });

  it("decided items have no Approve or Reject buttons", () => {
    setup({ pending: [], decided });

    const list = screen.getByRole("list", { name: "Decided suggestions" });
    expect(within(list).queryAllByRole("button")).toEqual([]);
  });

  it("shows no Decided list when nothing has been decided", () => {
    setup();
    expect(screen.queryByRole("list", { name: "Decided suggestions" })).toBeNull();
  });
});
