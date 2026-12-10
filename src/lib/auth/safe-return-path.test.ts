import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./safe-return-path";

// #32: after sign-in the user returns to the page they asked for, but only if
// the return URL is a same-origin relative path. Anything else falls back to
// "/", so the callbackUrl can't be used as an open redirect.

describe("safeReturnPath (#32): same-origin relative paths are kept", () => {
  it.each(["/", "/goals", "/goals?sort=date#top", "/invite/abc123?token=x", "/goals/a%20b"])(
    "keeps the same-origin path %s",
    (input) => {
      expect(safeReturnPath(input)).toBe(input);
    },
  );
});

describe("safeReturnPath (#32): non-string and empty input falls back to /", () => {
  it.each<[string, unknown]>([
    ["undefined", undefined],
    ["null", null],
    ["the number 42", 42],
    ["an empty object", {}],
    ["the empty string", ""],
  ])("falls back to / for %s", (_label, input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("safeReturnPath (#32): input without a leading slash falls back to /", () => {
  it.each<[string, string]>([
    ["the bare path goals", "goals"],
    ["the path with a leading space", " /goals"],
    ["the dot-relative path ./goals", "./goals"],
  ])("falls back to / for %s", (_label, input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("safeReturnPath (#32): absolute URLs fall back to /, even same-origin ones", () => {
  it.each([
    "https://evil.example",
    "http://localhost:3000/goals",
    "javascript:alert(1)",
    "data:text/html,hi",
    "HTTPS://evil.example",
  ])("falls back to / for the absolute URL %s", (input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("safeReturnPath (#32): protocol-relative and backslash paths fall back to /", () => {
  it.each([
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\\/evil.example",
  ])("falls back to / for the protocol-relative or backslash path %s", (input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("safeReturnPath (#32): percent-encoded protocol-relative paths fall back to /", () => {
  it.each([
    "%2F%2Fevil.example",
    "/%2F%2Fevil.example",
    "/%2fevil.example",
    "/%5Cevil.example",
    "/%5cevil.example",
    "/%252F%252Fevil.example",
  ])("falls back to / for the encoded path %s", (input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("safeReturnPath (#32): control characters that browsers strip fall back to /", () => {
  it.each<[string, string]>([
    ["a tab", "/\t/evil.example"],
    ["a line feed", "/\n/evil.example"],
    ["a carriage return", "/\r/evil.example"],
    ["a NUL character", "/\u0000/evil.example"],
    ["a percent-encoded tab (%09)", "/%09/evil.example"],
  ])("falls back to / when %s sits between the slashes", (_label, input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("safeReturnPath (#32): malformed percent-encoding falls back to /", () => {
  it("falls back to / for the truncated escape /%E0%A4%A", () => {
    expect(safeReturnPath("/%E0%A4%A")).toBe("/");
  });
});
