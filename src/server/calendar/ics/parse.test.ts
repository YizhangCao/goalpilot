import ical from "node-ical";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IcsImportError, type IcsErrorCode } from "./errors";
import { MAX_ICS_EVENTS, MAX_ICS_INTERVALS, MAX_ICS_PARSE_MS, parseIcsBusy } from "./parse";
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

function rejectionCode(
  text: string,
  window = WINDOW,
  options?: Parameters<typeof parseIcsBusy>[2],
): IcsErrorCode {
  try {
    parseIcsBusy(text, window, options);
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

  // #28 criterion 4, decided Dec 13: only start and end are ever stored or
  // shown, so text fields aren't checked for HTML, which calendar apps may put
  // in descriptions. Such a file is read like any other.
  it("reads an event whose text fields hold script or HTML like any other, returning only its times", () => {
    const busy = parseIcsBusy(
      calendar(
        vevent(
          "DTSTART:20261215T170000Z",
          "DTEND:20261215T180000Z",
          "SUMMARY:<script>alert('calendar text')</script>",
          'DESCRIPTION:<b>Agenda</b><a href="javascript:alert(1)">link</a>',
          'LOCATION:<iframe src="https://example.com"></iframe>',
          "X-ALT-DESC;FMTTYPE=text/html:<html><body><img src=x onerror=alert(1)></body></html>",
        ),
      ),
      WINDOW,
    );
    expect(iso(busy)).toEqual([["2026-12-15T17:00:00.000Z", "2026-12-15T18:00:00.000Z"]]);
    expect(Object.keys(busy[0]).sort()).toEqual(["end", "start"]);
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

  it("rejects more events than one import may expand, counting moved instances, before expanding any", () => {
    const expand = vi.spyOn(ical, "expandRecurringEvent");
    // Past events: none is in the window, so only the count can reject them.
    const past = (count: number) =>
      Array.from({ length: count }, () =>
        vevent("DTSTART:20250101T090000Z", "DTEND:20250101T100000Z"),
      );
    // A series and one moved instance of it: two events with one UID.
    const series = [
      [
        "BEGIN:VEVENT",
        "UID:series@test",
        "DTSTAMP:20261201T000000Z",
        "DTSTART:20250106T090000Z",
        "DTEND:20250106T100000Z",
        "RRULE:FREQ=WEEKLY;COUNT=3",
        "END:VEVENT",
      ],
      [
        "BEGIN:VEVENT",
        "UID:series@test",
        "DTSTAMP:20261201T000000Z",
        "RECURRENCE-ID:20250113T090000Z",
        "DTSTART:20250113T110000Z",
        "DTEND:20250113T120000Z",
        "END:VEVENT",
      ],
    ];
    expect(MAX_ICS_EVENTS).toBe(5000);

    expect(parseIcsBusy(calendar(...past(MAX_ICS_EVENTS)), WINDOW)).toEqual([]);
    expect(parseIcsBusy(calendar(...past(MAX_ICS_EVENTS - 2), ...series), WINDOW)).toEqual([]);

    expand.mockClear();
    expect(rejectionCode(calendar(...past(MAX_ICS_EVENTS + 1)))).toBe("too_many_events");
    expect(rejectionCode(calendar(...past(MAX_ICS_EVENTS - 1), ...series))).toBe("too_many_events");
    expect(expand).not.toHaveBeenCalled();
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

describe("parseIcsBusy: a time budget, checked between events (#28)", () => {
  const twoEvents = () =>
    calendar(
      vevent("DTSTART:20261215T120000Z", "DTEND:20261215T130000Z"),
      vevent("DTSTART:20261216T120000Z", "DTEND:20261216T130000Z"),
    );
  /** A clock that reads 0 when parsing starts and `later` on every read after. */
  const clockAt = (later: number) => {
    let reads = 0;
    return () => (reads++ === 0 ? 0 : later);
  };

  it("rejects the file once parsing has run past the budget, before expanding another event", () => {
    const expand = vi.spyOn(ical, "expandRecurringEvent");
    expect(MAX_ICS_PARSE_MS).toBe(2000);

    expect(rejectionCode(twoEvents(), WINDOW, { clock: clockAt(MAX_ICS_PARSE_MS + 1) })).toBe(
      "recurrence_too_large",
    );
    expect(expand).not.toHaveBeenCalled();
  });

  it("imports a file whose parsing ends exactly on the budget", () => {
    expect(parseIcsBusy(twoEvents(), WINDOW, { clock: clockAt(MAX_ICS_PARSE_MS) })).toHaveLength(2);
  });
});

describe("parseIcsBusy: recurring events (#28)", () => {
  // US daylight saving time starts on March 14, 2027.
  const MARCH = {
    from: new Date("2027-03-01T00:00:00Z"),
    to: new Date("2027-04-01T00:00:00Z"),
    timeZone: "America/New_York",
  };

  /** A weekly Monday 9:00 New York meeting from March 1, 2027, plus extra lines and components. */
  function weekly(extra: string[] = [], ...overrides: string[][]): string {
    return calendar(
      [
        "BEGIN:VEVENT",
        "UID:weekly@test",
        "DTSTAMP:20270101T000000Z",
        "DTSTART;TZID=America/New_York:20270301T090000",
        "DTEND;TZID=America/New_York:20270301T100000",
        "RRULE:FREQ=WEEKLY",
        ...extra,
        "END:VEVENT",
      ],
      ...overrides,
    );
  }

  function override(recurrenceId: string, ...lines: string[]): string[] {
    return [
      "BEGIN:VEVENT",
      "UID:weekly@test",
      "DTSTAMP:20270101T000000Z",
      `RECURRENCE-ID;TZID=America/New_York:${recurrenceId}`,
      ...lines,
      "END:VEVENT",
    ];
  }

  it("expands a weekly event in the window and keeps 9:00 local across the DST change", () => {
    expect(iso(parseIcsBusy(weekly(), MARCH))).toEqual([
      ["2027-03-01T14:00:00.000Z", "2027-03-01T15:00:00.000Z"],
      ["2027-03-08T14:00:00.000Z", "2027-03-08T15:00:00.000Z"],
      ["2027-03-15T13:00:00.000Z", "2027-03-15T14:00:00.000Z"],
      ["2027-03-22T13:00:00.000Z", "2027-03-22T14:00:00.000Z"],
      ["2027-03-29T13:00:00.000Z", "2027-03-29T14:00:00.000Z"],
    ]);
  });

  it("leaves out dates listed in EXDATE", () => {
    const busy = parseIcsBusy(weekly(["EXDATE;TZID=America/New_York:20270315T090000"]), MARCH);
    expect(iso(busy).map(([start]) => start)).not.toContain("2027-03-15T13:00:00.000Z");
    expect(busy).toHaveLength(4);
  });

  it("uses the moved time of an instance changed with RECURRENCE-ID", () => {
    const text = weekly(
      [],
      override(
        "20270308T090000",
        "DTSTART;TZID=America/New_York:20270308T110000",
        "DTEND;TZID=America/New_York:20270308T120000",
      ),
    );
    const starts = iso(parseIcsBusy(text, MARCH)).map(([start]) => start);
    expect(starts).toContain("2027-03-08T16:00:00.000Z");
    expect(starts).not.toContain("2027-03-08T14:00:00.000Z");
  });

  it("drops an instance cancelled with RECURRENCE-ID", () => {
    const text = weekly(
      [],
      override(
        "20270315T090000",
        "DTSTART;TZID=America/New_York:20270315T090000",
        "DTEND;TZID=America/New_York:20270315T100000",
        "STATUS:CANCELLED",
      ),
    );
    const starts = iso(parseIcsBusy(text, MARCH)).map(([start]) => start);
    expect(starts).not.toContain("2027-03-15T13:00:00.000Z");
    expect(starts).toHaveLength(4);
  });

  it("expands only inside the window for a series that started years ago", () => {
    const text = calendar(
      vevent("DTSTART:20200106T150000Z", "DTEND:20200106T160000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO"),
    );
    const busy = parseIcsBusy(text, WINDOW);
    expect(busy).toHaveLength(5);
    expect(busy[0].start.toISOString()).toBe("2026-12-14T15:00:00.000Z");
  });

  it("expands a recurring all-day event and a recurring floating time in the user's time zone", () => {
    const text = calendar(
      vevent(
        "DTSTART;VALUE=DATE:20261215",
        "DTEND;VALUE=DATE:20261216",
        "RRULE:FREQ=DAILY;COUNT=2",
      ),
      vevent("DTSTART:20261221T090000", "DTEND:20261221T093000", "RRULE:FREQ=DAILY;COUNT=2"),
    );
    expect(iso(parseIcsBusy(text, WINDOW))).toEqual([
      ["2026-12-15T05:00:00.000Z", "2026-12-16T05:00:00.000Z"],
      ["2026-12-16T05:00:00.000Z", "2026-12-17T05:00:00.000Z"],
      ["2026-12-21T14:00:00.000Z", "2026-12-21T14:30:00.000Z"],
      ["2026-12-22T14:00:00.000Z", "2026-12-22T14:30:00.000Z"],
    ]);
  });

  it("rejects a rule it can't read", () => {
    const text = calendar(
      vevent("DTSTART:20261215T120000Z", "DTEND:20261215T130000Z", "RRULE:FREQ=SOMETIMES"),
    );
    expect(rejectionCode(text)).toBe("malformed");
  });

  it.each(["FREQ=SECONDLY", "FREQ=MINUTELY"])(
    "rejects a rule that repeats too often (%s) with its own message",
    (rule) => {
      const text = calendar(
        vevent("DTSTART:20261215T120000Z", "DTEND:20261215T120001Z", `RRULE:${rule}`),
      );
      expect(rejectionCode(text)).toBe("recurrence_too_large");
      try {
        parseIcsBusy(text, WINDOW);
      } catch (error) {
        expect((error as Error).message).toBe(
          "A repeating event in the file repeats too often to import.",
        );
      }
    },
  );

  it("rejects a hostile file of almost 1 MB of fast rules within seconds", () => {
    const rules = ["FREQ=MINUTELY;BYHOUR=9", "FREQ=HOURLY;BYMONTH=2", "FREQ=SECONDLY;BYMONTH=2"];
    const events: string[][] = [];
    let size = 0;
    for (let index = 0; size < MAX_ICS_BYTES - 1000; index += 1) {
      const lines = vevent(
        "DTSTART:20261215T090000Z",
        "DTEND:20261215T090100Z",
        `RRULE:${rules[index % rules.length]}`,
      );
      size += lines.join("\r\n").length + 2;
      events.push(lines);
    }
    const started = performance.now();
    expect(rejectionCode(calendar(...events))).toBe("too_many_events");
    expect(performance.now() - started).toBeLessThan(5000);
  });

  describe("rules that match nothing in the window, so no busy range is kept", () => {
    // About 140 bytes each: almost 1 MB holds about 7,000.
    const nothingInWindow = (count: number) =>
      Array.from({ length: count }, () =>
        vevent("DTSTART:20261215T090000Z", "DTEND:20261215T090100Z", "RRULE:FREQ=HOURLY;BYMONTH=6"),
      );

    it("rejects almost 1 MB of them within seconds", () => {
      const events: string[][] = [];
      let size = 0;
      while (size < MAX_ICS_BYTES - 1000) {
        const [lines] = nothingInWindow(1);
        size += lines.join("\r\n").length + 2;
        events.push(lines);
      }
      expect(events.length).toBeGreaterThan(MAX_ICS_EVENTS);

      const started = performance.now();
      expect(rejectionCode(calendar(...events))).toBe("too_many_events");
      expect(performance.now() - started).toBeLessThan(5000);
    });

    it("imports the most events allowed within seconds, with no busy time", () => {
      const started = performance.now();
      expect(parseIcsBusy(calendar(...nothingInWindow(MAX_ICS_EVENTS)), WINDOW)).toEqual([]);
      expect(performance.now() - started).toBeLessThan(5000);
    });
  });
});
