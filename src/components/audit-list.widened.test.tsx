import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AuditList } from "./audit-list";

// No field the real schema accepts can hold markup, so a valid entry can't show
// whether fields are rendered as text or as HTML. This file widens the schema
// to accept any string, as a later change might, and checks that the list
// still renders field values as plain text.
vi.mock("@/lib/schemas/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/schemas/audit")>();
  return {
    ...actual,
    auditEntrySchema: z.object({
      type: actual.auditEventTypeSchema,
      summary: z.record(z.string(), z.string()),
    }),
  };
});

describe("AuditList with a widened summary schema", () => {
  it("renders a field value as text, never as HTML", () => {
    const markup = '<img src="x" onerror="alert(1)"><b>bold</b>';
    const { container } = render(
      <AuditList
        entries={[
          {
            id: "cjld2cjxh0004qzrmn831i7rn",
            type: "write",
            createdAt: "2026-12-09T12:00:00.000Z",
            summary: { calendarEventId: markup },
          },
        ]}
        type={null}
      />,
    );

    const dd = container.querySelector("dd");
    expect(dd).not.toBeNull();
    expect(dd?.children).toHaveLength(0);
    expect(dd?.textContent).toBe(markup);
  });
});
