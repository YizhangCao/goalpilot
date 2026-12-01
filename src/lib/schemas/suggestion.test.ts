import { describe, expect, it } from "vitest";
import { agentSuggestionSchema } from "./suggestion";

const goalId = "cjld2cjxh0000qzrmn831i7rn";

const valid = {
  goalId,
  start: "2026-12-02T09:00:00-05:00",
  end: "2026-12-02T11:00:00-05:00",
  reason: "Free 2-hour window, deadline in 3 days",
};

describe("agentSuggestionSchema", () => {
  it("parses a well-formed suggestion into Dates", () => {
    const suggestion = agentSuggestionSchema.parse(valid);
    expect(suggestion).toEqual({
      goalId,
      start: new Date("2026-12-02T14:00:00.000Z"),
      end: new Date("2026-12-02T16:00:00.000Z"),
      reason: "Free 2-hour window, deadline in 3 days",
    });
    expect(suggestion.start).toBeInstanceOf(Date);
    expect(suggestion.end).toBeInstanceOf(Date);
  });
});
