// Daytime-hours cases T1–T4 from docs/business-rules.md §4.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { addDaytimeMinutes, FakeClock, formatLocal, localDateTime, startOfLocalDay } from "@/time";

const reply = config.timers.vendor_reply_window_daytime_minutes;

describe("vendor reply window (4 daytime hours, 08:00–21:00 PT)", () => {
  // 2026-12-05 is a Saturday.
  it.each([
    { id: "T1", sent: ["2026-12-05", "10:00"], due: ["2026-12-05", "14:00"] },
    { id: "T2", sent: ["2026-12-04", "19:00"], due: ["2026-12-05", "10:00"] },
    { id: "T3", sent: ["2026-12-05", "22:30"], due: ["2026-12-06", "12:00"] },
    { id: "T4", sent: ["2026-12-06", "20:30"], due: ["2026-12-07", "11:30"] },
  ])("$id: $sent → $due", ({ sent, due }) => {
    const at = addDaytimeMinutes(localDateTime(sent[0], sent[1]), reply, config);
    expect(at).toEqual(localDateTime(due[0], due[1]));
  });

  it("before 08:00 the window starts at 08:00", () => {
    expect(addDaytimeMinutes(localDateTime("2026-12-05", "06:15"), reply, config)).toEqual(
      localDateTime("2026-12-05", "12:00"),
    );
  });

  it("handles the spring-forward night (Mar 14, 2027) in local time", () => {
    const at = addDaytimeMinutes(localDateTime("2027-03-13", "19:00"), reply, config);
    expect(formatLocal(at, config)).toBe("2027-03-14 10:00");
  });

  it("handles the fall-back night (Nov 7, 2027) in local time", () => {
    const at = addDaytimeMinutes(localDateTime("2027-11-06", "20:00"), reply, config);
    expect(formatLocal(at, config)).toBe("2027-11-07 11:00");
  });

  it("the halfway reminder is 2 daytime hours in", () => {
    const sent = localDateTime("2026-12-04", "20:00");
    const half = addDaytimeMinutes(sent, reply * config.timers.vendor_reminder_at_fraction, config);
    expect(half).toEqual(localDateTime("2026-12-05", "09:00"));
  });
});

describe("UTC storage, Pacific display", () => {
  it("localDateTime returns the UTC instant for a Pacific wall-clock time", () => {
    expect(localDateTime("2026-12-05", "10:00").toISOString()).toBe("2026-12-05T18:00:00.000Z");
    expect(localDateTime("2027-07-04", "10:00").toISOString()).toBe("2027-07-04T17:00:00.000Z");
  });
  it("startOfLocalDay is Pacific midnight", () => {
    expect(startOfLocalDay(new Date("2026-12-06T05:00:00Z"), config).toISOString()).toBe("2026-12-05T08:00:00.000Z");
  });
});

describe("fake clock", () => {
  it("starts where you set it and only moves when told", () => {
    const clock = new FakeClock(new Date("2026-12-05T18:00:00Z"));
    expect(clock.now().toISOString()).toBe("2026-12-05T18:00:00.000Z");
    clock.advanceMinutes(90);
    expect(clock.now().toISOString()).toBe("2026-12-05T19:30:00.000Z");
    clock.set(new Date("2027-01-01T00:00:00Z"));
    expect(clock.now().toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
