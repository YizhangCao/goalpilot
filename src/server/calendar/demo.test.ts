import { describe, expect, it } from "vitest";
import type { TimeRange } from "@/lib/approval/queue";
import { DEMO_TIME_ZONE, createDemoSource } from "./demo";
import { readBusy } from "./source";

const OWNER = "owner-alice";

/** Builds a TimeRange from two ISO strings. */
function range(start: string, end: string): TimeRange {
  return { start: new Date(start), end: new Date(end) };
}

// Thursday 2026-12-10, 08:00 PST (UTC-8) = 16:00Z.
const NOW = "2026-12-10T08:00:00-08:00";
// The local week of NOW: [Thu Dec 10 00:00 PST, Thu Dec 17 00:00 PST).
const WEEK = range("2026-12-10T00:00:00-08:00", "2026-12-17T00:00:00-08:00");

function demo(now: string = NOW, timeZone: string = DEMO_TIME_ZONE) {
  return createDemoSource({ now: new Date(now), timeZone });
}

// The sample week for NOW, in UTC (PST = UTC-8, so local + 8h):
const EXPECTED_WEEK: TimeRange[] = [
  // day 0, Thu Dec 10: class 10:00–11:30 PST
  range("2026-12-10T18:00:00Z", "2026-12-10T19:30:00Z"),
  // day 1, Fri Dec 11: meeting 14:00–15:00 PST
  range("2026-12-11T22:00:00Z", "2026-12-11T23:00:00Z"),
  // day 2, Sat Dec 12: class 10:00–11:30 PST
  range("2026-12-12T18:00:00Z", "2026-12-12T19:30:00Z"),
  // day 2, Sat Dec 12: busy evening 17:00–21:00 PST = Dec 13 01:00Z–05:00Z
  range("2026-12-13T01:00:00Z", "2026-12-13T05:00:00Z"),
  // day 3, Sun Dec 13: meeting 13:00–13:30 PST
  range("2026-12-13T21:00:00Z", "2026-12-13T21:30:00Z"),
  // day 4, Mon Dec 14: class 10:00–11:30 PST
  range("2026-12-14T18:00:00Z", "2026-12-14T19:30:00Z"),
  // days 5 and 6 (Dec 15, Dec 16) are free
];

describe("demo source: built-in sample busy times placed relative to now", () => {
  it("has the id demo", () => {
    expect(demo().id).toBe("demo");
  });

  it("returns the classes, meetings and busy evening of the local week of now", async () => {
    expect(await demo().getBusy(OWNER, WEEK)).toEqual(EXPECTED_WEEK);
  });

  it("ignores the owner", async () => {
    expect(await demo().getBusy("owner-bob", WEEK)).toEqual(EXPECTED_WEEK);
  });

  it("returns only start and end as Dates for each busy time", async () => {
    const busy = await demo().getBusy(OWNER, WEEK);
    expect(busy.length).toBeGreaterThan(0);
    for (const item of busy) {
      expect(Object.keys(item).sort()).toEqual(["end", "start"]);
      expect(item.start).toBeInstanceOf(Date);
      expect(item.end).toBeInstanceOf(Date);
    }
  });

  it("passes through readBusy unchanged", async () => {
    expect(await readBusy(demo(), OWNER, WEEK, async () => {})).toEqual(EXPECTED_WEEK);
  });

  it("shifts the week when now is one day later", async () => {
    // now = Fri Dec 11 08:00 PST, so day 0 is Dec 11: only the class, 10:00–11:30 PST.
    const source = demo("2026-12-11T08:00:00-08:00");
    const dec11 = range("2026-12-11T00:00:00-08:00", "2026-12-12T00:00:00-08:00");
    expect(await source.getBusy(OWNER, dec11)).toEqual([
      range("2026-12-11T18:00:00Z", "2026-12-11T19:30:00Z"),
    ]);
  });

  it("keeps a block on day 0 that is earlier than now", async () => {
    // now = Thu Dec 10 12:00 PST, after the 10:00–11:30 class; the range still includes it.
    const source = demo("2026-12-10T12:00:00-08:00");
    const dec10 = range("2026-12-10T00:00:00-08:00", "2026-12-11T00:00:00-08:00");
    expect(await source.getBusy(OWNER, dec10)).toEqual([
      range("2026-12-10T18:00:00Z", "2026-12-10T19:30:00Z"),
    ]);
  });

  it("clips blocks to the requested range", async () => {
    // 10:30–11:00 PST on day 0 = 18:30Z–19:00Z, inside the 18:00Z–19:30Z class.
    const clipped = range("2026-12-10T10:30:00-08:00", "2026-12-10T11:00:00-08:00");
    expect(await demo().getBusy(OWNER, clipped)).toEqual([
      range("2026-12-10T18:30:00Z", "2026-12-10T19:00:00Z"),
    ]);
  });

  it("returns nothing for days 5 and 6", async () => {
    const days5to6 = range("2026-12-15T00:00:00-08:00", "2026-12-17T00:00:00-08:00");
    expect(await demo().getBusy(OWNER, days5to6)).toEqual([]);
  });

  it("repeats every 7 days, so day 7 has the day-0 class", async () => {
    // day 7 = Thu Dec 17: class 10:00–11:30 PST = 18:00Z–19:30Z.
    const day7 = range("2026-12-17T00:00:00-08:00", "2026-12-18T00:00:00-08:00");
    expect(await demo().getBusy(OWNER, day7)).toEqual([
      range("2026-12-17T18:00:00Z", "2026-12-17T19:30:00Z"),
    ]);
  });

  it("places blocks at local times across a daylight saving change", async () => {
    // now = Fri Mar 12 2027 12:00 PST. DST starts Sun Mar 14 2027 at 02:00 local.
    const source = demo("2027-03-12T12:00:00-08:00");

    // day 0, Fri Mar 12 (PST, UTC-8): class 10:00 PST = 18:00Z.
    const mar12 = range("2027-03-12T00:00:00-08:00", "2027-03-13T00:00:00-08:00");
    expect(await source.getBusy(OWNER, mar12)).toEqual([
      range("2027-03-12T18:00:00Z", "2027-03-12T19:30:00Z"),
    ]);

    // day 2, Sun Mar 14 (PDT, UTC-7 from 02:00): local day is
    // [Mar 14 00:00 PST = 08:00Z, Mar 15 00:00 PDT = 07:00Z).
    // class 10:00–11:30 PDT = 17:00Z–18:30Z; evening 17:00–21:00 PDT = Mar 15 00:00Z–04:00Z.
    const mar14 = range("2027-03-14T08:00:00Z", "2027-03-15T07:00:00Z");
    expect(await source.getBusy(OWNER, mar14)).toEqual([
      range("2027-03-14T17:00:00Z", "2027-03-14T18:30:00Z"),
      range("2027-03-15T00:00:00Z", "2027-03-15T04:00:00Z"),
    ]);
  });

  it("uses the given time zone", async () => {
    const source = demo("2026-12-10T08:00:00Z", "UTC");
    const dec10 = range("2026-12-10T00:00:00Z", "2026-12-11T00:00:00Z");
    expect(await source.getBusy(OWNER, dec10)).toEqual([
      range("2026-12-10T10:00:00Z", "2026-12-10T11:30:00Z"),
    ]);
  });
});

describe("demo source: the same now always gives the same result", () => {
  it("gives equal results for two sources created with equal now", async () => {
    const first = createDemoSource({ now: new Date(NOW), timeZone: DEMO_TIME_ZONE });
    const second = createDemoSource({ now: new Date(NOW), timeZone: DEMO_TIME_ZONE });
    expect(await second.getBusy(OWNER, WEEK)).toEqual(await first.getBusy(OWNER, WEEK));
  });

  it("gives equal results when one source is called twice", async () => {
    const source = demo();
    const first = await source.getBusy(OWNER, WEEK);
    const second = await source.getBusy(OWNER, WEEK);
    expect(second).toEqual(first);
    expect(second).toEqual(EXPECTED_WEEK);
  });
});
