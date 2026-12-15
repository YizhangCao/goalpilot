import { describe, expect, it } from "vitest";
import { IcsImportError } from "./errors";
import { MAX_ICS_BYTES, checkIcsUpload } from "./upload";

function rejection(file: { name: string; size: number }): IcsImportError {
  try {
    checkIcsUpload(file);
  } catch (error) {
    if (error instanceof IcsImportError) return error;
    throw error;
  }
  throw new Error("expected checkIcsUpload to reject the file");
}

describe("checkIcsUpload (#28)", () => {
  it("allows files of at most 1 MB", () => {
    expect(MAX_ICS_BYTES).toBe(1024 * 1024);
  });

  it("accepts an .ics file up to 1 MB, whatever the extension's case", () => {
    expect(() => checkIcsUpload({ name: "calendar.ics", size: 120 })).not.toThrow();
    expect(() => checkIcsUpload({ name: "Work.ICS", size: MAX_ICS_BYTES })).not.toThrow();
  });

  it.each(["calendar.txt", "calendar.ics.exe", "ics", "calendar"])(
    "rejects %s as another file type",
    (name) => {
      const error = rejection({ name, size: 120 });
      expect(error.code).toBe("not_ics");
      expect(error.message).toBe("Choose an .ics calendar file.");
    },
  );

  it("rejects an empty file", () => {
    const error = rejection({ name: "calendar.ics", size: 0 });
    expect(error.code).toBe("empty");
    expect(error.message).toBe("The file is empty.");
  });

  it("rejects a file over 1 MB", () => {
    const error = rejection({ name: "calendar.ics", size: MAX_ICS_BYTES + 1 });
    expect(error.code).toBe("too_large");
    expect(error.message).toBe("The file is larger than 1 MB.");
  });

  it("checks the type first, so a large image gets the type message", () => {
    expect(rejection({ name: "photo.png", size: 5 * MAX_ICS_BYTES }).code).toBe("not_ics");
  });

  it("never repeats the file name in its message", () => {
    const error = rejection({ name: "<img src=x onerror=alert(1)>.txt", size: 10 });
    expect(error.message).not.toContain("<img");
    expect(error.message).not.toContain(".txt");
  });
});
