import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuditList, type AuditEntryView } from "./audit-list";

const entries: AuditEntryView[] = [
  {
    id: "cjld2cjxh0002qzrmn831i7rn",
    type: "decision",
    createdAt: "2026-12-09T11:00:00.000Z",
    summary: { suggestionId: "cjld2cjxh0009qzrmn831i7rn", decision: "approved" },
  },
  {
    id: "cjld2cjxh0001qzrmn831i7rn",
    type: "read",
    createdAt: "2026-12-09T10:00:00.000Z",
    summary: {
      source: "google_calendar",
      range: { start: "2026-12-09T00:00:00.000Z", end: "2026-12-16T00:00:00.000Z" },
    },
  },
];

describe("AuditList", () => {
  it("renders entries in the given order with their type, time and summary", () => {
    render(<AuditList entries={entries} type={null} />);

    const items = within(screen.getByRole("list", { name: "Audit log" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("Decision");
    expect(items[0].textContent).toContain("approved");
    expect(items[0].querySelector("time")?.getAttribute("dateTime")).toBe(
      "2026-12-09T11:00:00.000Z",
    );
    expect(items[1].textContent).toContain("Read");
    expect(items[1].textContent).toContain("google_calendar");
    expect(items[1].textContent).toContain("2026-12-09T00:00:00.000Z – 2026-12-16T00:00:00.000Z");
  });

  it("says so when there are no entries", () => {
    render(<AuditList entries={[]} type="write" />);
    expect(screen.getByText("No audit entries yet.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Audit log" })).toBeNull();
  });

  it("links each type filter and marks the current one", () => {
    render(<AuditList entries={entries} type="read" />);

    const nav = screen.getByRole("navigation", { name: "Filter by type" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["All", "/audit"],
      ["Read", "/audit?type=read"],
      ["Suggestion", "/audit?type=suggestion"],
      ["Decision", "/audit?type=decision"],
      ["Write", "/audit?type=write"],
    ]);
    expect(within(nav).getByRole("link", { name: "Read" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(within(nav).getByRole("link", { name: "All" }).getAttribute("aria-current")).toBeNull();
  });

  it("marks All as current when no type is selected", () => {
    render(<AuditList entries={entries} type={null} />);
    const nav = screen.getByRole("navigation", { name: "Filter by type" });
    expect(within(nav).getByRole("link", { name: "All" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });
});

describe("AuditList plain text", () => {
  it("renders summary values as plain text", () => {
    const markup = '<img src="x" onerror="alert(1)"><b>bold</b>';
    const { container } = render(
      <AuditList
        entries={[
          {
            id: "cjld2cjxh0003qzrmn831i7rn",
            type: "write",
            createdAt: "2026-12-09T12:00:00.000Z",
            summary: { suggestionId: markup, calendarEventId: markup },
          },
        ]}
        type={null}
      />,
    );

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getAllByText(markup)).toHaveLength(2);
  });
});
