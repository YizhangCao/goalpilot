import { describe, expect, it } from "vitest";

// Throwaway CI canary for #17: must fail the Tests and coverage job.
describe("CI canary", () => {
  it("fails on purpose", () => {
    expect(1 + 1).toBe(3);
  });
});
