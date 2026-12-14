import { describe, expect, it } from "vitest";
import { timeRangeSchema } from "./time-range";

describe("timeRangeSchema", () => {
  it("parses Date and ISO datetime values into Dates", () => {
    expect(
      timeRangeSchema.parse({
        start: "2026-12-10T17:00:00Z",
        end: new Date("2026-12-10T18:00:00Z"),
      }),
    ).toEqual({ start: new Date("2026-12-10T17:00:00Z"), end: new Date("2026-12-10T18:00:00Z") });
  });

  it.each([
    ["an invalid Date", { start: new Date("nope"), end: new Date("2026-12-10T18:00:00Z") }],
    ["a date without a time", { start: "2026-12-10", end: "2026-12-11T00:00:00Z" }],
    ["a datetime without an offset", { start: "2026-12-10T17:00:00", end: "2026-12-10T18:00:00Z" }],
    ["a number", { start: 0, end: "2026-12-10T18:00:00Z" }],
    ["a missing end", { start: "2026-12-10T17:00:00Z" }],
    ["start equal to end", { start: "2026-12-10T17:00:00Z", end: "2026-12-10T17:00:00Z" }],
    ["start after end", { start: "2026-12-10T18:00:00Z", end: "2026-12-10T17:00:00Z" }],
  ])("rejects a range with %s", (_name, input) => {
    expect(timeRangeSchema.safeParse(input).success).toBe(false);
  });
});
