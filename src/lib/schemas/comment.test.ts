import { describe, expect, it } from "vitest";
import { z } from "zod";
import { commentCreateSchema } from "./comment";

const messages = (input: unknown) => {
  const result = commentCreateSchema.safeParse(input);
  return result.success ? [] : (z.flattenError(result.error).fieldErrors.body ?? []);
};

describe("commentCreateSchema (#30)", () => {
  it("accepts a body of 1 to 1000 characters and trims it", () => {
    expect(commentCreateSchema.parse({ body: "  Nice progress  " })).toEqual({
      body: "Nice progress",
    });
    expect(commentCreateSchema.parse({ body: "x" }).body).toBe("x");
    expect(commentCreateSchema.parse({ body: "x".repeat(1000) }).body).toHaveLength(1000);
  });

  it.each([undefined, null, "", "   ", 42])("rejects a missing or blank body (%j)", (body) => {
    expect(messages({ body })).toEqual(["Comment can't be empty"]);
  });

  it("rejects a body over 1000 characters", () => {
    expect(messages({ body: "x".repeat(1001) })).toEqual([
      "Comment must be 1000 characters or fewer",
    ]);
  });

  it("drops unknown keys, so a client can't pick the author or the goal", () => {
    expect(
      commentCreateSchema.parse({ body: "Hi", authorId: "someone", goalId: "another" }),
    ).toEqual({ body: "Hi" });
  });
});
