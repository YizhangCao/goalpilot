import { afterEach, describe, expect, it, vi } from "vitest";
import { IcsImportError, type IcsErrorCode } from "./errors";
import { MAX_ICS_INTERVALS, parseIcsBusy } from "./parse";
import { MAX_ICS_BYTES } from "./upload";

// The window an import covers: from the upload time, 31 days ahead.
const WINDOW = {
  from: new Date("2026-12-14T00:00:00Z"),
  to: new Date("2027-01-14T00:00:00Z"),
  timeZone: "America/New_York",
};

let uid = 0;

/** One VEVENT with a fresh UID and a DTSTAMP, plus the given property lines. */
function vevent(...lines: string[]): string[] {
  uid += 1;
  return [
    "BEGIN:VEVENT",
    `UID:event-${uid}@test`,
    "DTSTAMP:20261201T000000Z",
    ...lines,
    "END:VEVENT",
  ];
}

function calendar(...components: string[][]): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GoalPilot tests//EN",
    ...components.flat(),
    "END:VCALENDAR",
  ].join("\r\n");
}

function iso(ranges: { start: Date; end: Date }[]): [string, string][] {
  return ranges.map((range) => [range.start.toISOString(), range.end.toISOString()]);
}

function rejectionCode(text: string, window = WINDOW): IcsErrorCode {
  try {
    parseIcsBusy(text, window);
  } catch (error) {
    if (error instanceof IcsImportError) return error.code;
    throw error;
  }
  throw new Error("expected parseIcsBusy to reject the file");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseIcsBusy: events become busy ranges (#28)", () => {
  it("reads an event in UTC and returns only its start and end", () => {
    const busy = parseIcsBusy(
      calendar(
        vevent(
          "DTSTART:20261215T170000Z",
          "DTEND:20261215T180000Z",
          "SUMMARY:Interview",
          "DESCRIPTION:Room 4",
          "LOCATION:Office",
          "ATTENDEE:mailto:someone@example.com",
        ),
      ),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-15T17:00:00.000Z", "2026-12-15T18:00:00.000Z"]]);
    expect(Object.keys(busy[0]).sort()).toEqual(["end", "start"]);
  });

  it("reads an event with an IANA time zone", () => {
    const busy = parseIcsBusy(
      calendar(
        vevent(
          "DTSTART;TZID=America/New_York:20261215T090000",
          "DTEND;TZID=America/New_York:20261215T100000",
        ),
      ),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-15T14:00:00.000Z", "2026-12-15T15:00:00.000Z"]]);
  });

  it("reads an event with a Windows time zone name, as Outlook exports it", () => {
    const busy = parseIcsBusy(
      calendar(
        vevent(
          "DTSTART;TZID=Eastern Standard Time:20261215T090000",
          "DTEND;TZID=Eastern Standard Time:20261215T100000",
        ),
      ),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-15T14:00:00.000Z", "2026-12-15T15:00:00.000Z"]]);
  });

  it("reads a floating time (no zone) in the user's time zone", () => {
    const text = calendar(vevent("DTSTART:20261215T090000", "DTEND:20261215T100000"));
    expect(iso(parseIcsBusy(text, WINDOW))).toEqual([
      ["2026-12-15T14:00:00.000Z", "2026-12-15T15:00:00.000Z"],
    ]);
    expect(iso(parseIcsBusy(text, { ...WINDOW, timeZone: "Asia/Tokyo" }))).toEqual([
      ["2026-12-15T00:00:00.000Z", "2026-12-15T01:00:00.000Z"],
    ]);
  });

  it("makes an all-day event busy from midnight to midnight in the user's time zone", () => {
    const busy = parseIcsBusy(
      calendar(vevent("DTSTART;VALUE=DATE:20261216", "DTEND;VALUE=DATE:20261218")),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-16T05:00:00.000Z", "2026-12-18T05:00:00.000Z"]]);
  });

  it("makes an all-day event with no end busy for that one day", () => {
    const busy = parseIcsBusy(calendar(vevent("DTSTART;VALUE=DATE:20261216")), {
      ...WINDOW,
      timeZone: "Asia/Tokyo",
    });
    expect(iso(busy)).toEqual([["2026-12-15T15:00:00.000Z", "2026-12-16T15:00:00.000Z"]]);
  });

  it("uses DURATION when there is no DTEND", () => {
    const busy = parseIcsBusy(
      calendar(vevent("DTSTART:20261215T120000Z", "DURATION:PT1H30M")),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-15T12:00:00.000Z", "2026-12-15T13:30:00.000Z"]]);
  });

  it("drops an event with a start time and no end, which takes no time (RFC 5545 3.6.1)", () => {
    expect(parseIcsBusy(calendar(vevent("DTSTART:20261215T120000Z")), WINDOW)).toEqual([]);
  });

  it("skips cancelled events", () => {
    const busy = parseIcsBusy(
      calendar(
        vevent("DTSTART:20261215T120000Z", "DTEND:20261215T130000Z", "STATUS:CANCELLED"),
        vevent("DTSTART:20261216T120000Z", "DTEND:20261216T130000Z", "STATUS:CONFIRMED"),
      ),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-16T12:00:00.000Z", "2026-12-16T13:00:00.000Z"]]);
  });

  it("counts a transparent event as busy, like every other VEVENT", () => {
    const busy = parseIcsBusy(
      calendar(vevent("DTSTART:20261215T120000Z", "DTEND:20261215T130000Z", "TRANSP:TRANSPARENT")),
      WINDOW,
    );
    expect(busy).toHaveLength(1);
  });

  it("ignores components other than VEVENT", () => {
    const todo = [
      "BEGIN:VTODO",
      "UID:todo-1@test",
      "DTSTAMP:20261201T000000Z",
      "DTSTART:20261215T120000Z",
      "DUE:20261215T130000Z",
      "END:VTODO",
    ];
    expect(parseIcsBusy(calendar(todo), WINDOW)).toEqual([]);
  });

  it("keeps only the part of each event inside the window, sorted by start", () => {
    const busy = parseIcsBusy(
      calendar(
        vevent("DTSTART:20261220T120000Z", "DTEND:20261220T130000Z"),
        vevent("DTSTART:20261213T230000Z", "DTEND:20261214T010000Z"),
        vevent("DTSTART:20261210T120000Z", "DTEND:20261210T130000Z"),
        vevent("DTSTART:20270113T230000Z", "DTEND:20270114T020000Z"),
        vevent("DTSTART:20270120T120000Z", "DTEND:20270120T130000Z"),
      ),
      WINDOW,
    );
    expect(iso(busy)).toEqual([
      ["2026-12-14T00:00:00.000Z", "2026-12-14T01:00:00.000Z"],
      ["2026-12-20T12:00:00.000Z", "2026-12-20T13:00:00.000Z"],
      ["2027-01-13T23:00:00.000Z", "2027-01-14T00:00:00.000Z"],
    ]);
  });

  it("accepts a byte order mark, surrounding blank lines and LF line endings", () => {
    const text = `﻿\n${calendar(vevent("DTSTART:20261215T120000Z", "DTEND:20261215T130000Z")).replaceAll("\r\n", "\n")}\n\n`;
    expect(parseIcsBusy(text, WINDOW)).toHaveLength(1);
  });
});

describe("parseIcsBusy: rejected files (#28)", () => {
  it("rejects text that isn't a calendar", () => {
    expect(rejectionCode("hello")).toBe("not_ics");
    expect(rejectionCode("<html><body>BEGIN:VCALENDAR</body></html>")).toBe("not_ics");
  });

  it("rejects an empty or blank file", () => {
    expect(rejectionCode("")).toBe("empty");
    expect(rejectionCode(" \r\n\t")).toBe("empty");
  });

  it("rejects text over 1 MB even if the upload check was skipped", () => {
    const padding = `X-PAD:${"a".repeat(MAX_ICS_BYTES)}`;
    expect(rejectionCode(calendar([padding]))).toBe("too_large");
  });

  it("rejects a calendar that isn't closed", () => {
    expect(
      rejectionCode(calendar(vevent("DTSTART:20261215T120000Z")).replace(/END:VCALENDAR$/, "")),
    ).toBe("malformed");
  });

  it.each([
    ["an unreadable start", ["DTSTART:notadate", "DTEND:20261215T130000Z"]],
    ["no start", ["DTEND:20261215T130000Z"]],
    ["an end before its start", ["DTSTART:20261215T130000Z", "DTEND:20261215T120000Z"]],
    ["an unreadable DURATION", ["DTSTART:20261215T120000Z", "DURATION:soon"]],
  ])("rejects an event with %s", (_label, lines) => {
    expect(rejectionCode(calendar(vevent(...lines)))).toBe("malformed");
  });

  it("rejects a time zone it can't resolve instead of guessing", () => {
    const text = calendar(
      vevent(
        "DTSTART;TZID=Mars/Olympus:20261215T090000",
        "DTEND;TZID=Mars/Olympus:20261215T100000",
      ),
    );
    expect(rejectionCode(text)).toBe("unknown_time_zone");
  });

  it("rejects more busy ranges than one import can hold", () => {
    const start = Date.UTC(2026, 11, 14);
    const events = Array.from({ length: MAX_ICS_INTERVALS + 1 }, (_, index) => {
      const begin = new Date(start + index * 10 * 60 * 1000);
      const end = new Date(begin.getTime() + 5 * 60 * 1000);
      const stamp = (date: Date) =>
        date
          .toISOString()
          .replace(/[-:]/g, "")
          .replace(/\.\d{3}/, "");
      return vevent(`DTSTART:${stamp(begin)}`, `DTEND:${stamp(end)}`);
    });
    expect(MAX_ICS_INTERVALS).toBe(2000);
    expect(rejectionCode(calendar(...events))).toBe("too_many_events");
  });

  it("gives a fixed message that repeats nothing from the file", () => {
    try {
      parseIcsBusy(
        calendar(vevent("DTSTART:<script>alert(1)</script>", "SUMMARY:<b>secret</b>")),
        WINDOW,
      );
      throw new Error("expected a rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(IcsImportError);
      const message = (error as Error).message;
      expect(message).toBe("The file isn't a valid calendar file.");
      expect(message).not.toMatch(/script|secret/);
    }
  });

  it("writes nothing from the file to the console", () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    rejectionCode(
      calendar(vevent("DTSTART:20261215T120000Z", "DURATION:secret-duration", "SUMMARY:secret")),
    );
    rejectionCode(calendar(vevent("DTSTART;TZID=Secret/Zone:20261215T090000", "SUMMARY:secret")));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("can't pollute Object.prototype through a UID", () => {
    parseIcsBusy(
      calendar([
        "BEGIN:VEVENT",
        "UID:__proto__",
        "DTSTAMP:20261201T000000Z",
        "DTSTART:20261215T120000Z",
        "DTEND:20261215T130000Z",
        "END:VEVENT",
      ]),
      WINDOW,
    );
    expect(({} as Record<string, unknown>).start).toBeUndefined();
    expect(({} as Record<string, unknown>).type).toBeUndefined();
  });

  it("refuses a window it can't use, as a programming error", () => {
    const text = calendar(vevent("DTSTART:20261215T120000Z", "DTEND:20261215T130000Z"));
    expect(() => parseIcsBusy(text, { ...WINDOW, to: WINDOW.from })).toThrow(RangeError);
    expect(() => parseIcsBusy(text, { ...WINDOW, timeZone: "Not/AZone" })).toThrow(RangeError);
  });
});
