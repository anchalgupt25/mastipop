// Pro calendar rules (flow 11): busy parts of a day, what blocks a party, which days can be marked,
// Google's token sealed at rest, the consent link, and the jobs feed (no family details).
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { blocks, busyDays, checkDay, partsBusy, partsWords } from "@/vendor/calendar";
import { authUrl, decryptToken, encryptToken, GOOGLE_SCOPE, googleSetup } from "@/vendor/google-calendar";
import { jobsFeed, type MyJob } from "@/vendor/my-jobs";

// 2027-01-09 is a Saturday; Los Angeles is UTC-8 in January.
const at = (local: string) => new Date(`${local}-08:00`);

describe("partsBusy: Google's busy times become busy parts of the day", () => {
  it.each([
    ["a 2-hour afternoon appointment", [["2027-01-09T13:00", "2027-01-09T15:00"]], ["afternoon"]],
    ["a 15-minute call is not enough", [["2027-01-09T13:00", "2027-01-09T13:15"]], []],
    ["exactly min_busy_minutes counts", [["2027-01-09T09:00", "2027-01-09T10:00"]], ["morning"]],
    ["short bits add up inside one part", [["2027-01-09T18:00", "2027-01-09T18:30"], ["2027-01-09T20:00", "2027-01-09T20:30"]], ["evening"]],
    ["an all-day trip covers all three", [["2027-01-09T00:00", "2027-01-10T00:00"]], ["morning", "afternoon", "evening"]],
    ["spanning two parts, half an hour in each", [["2027-01-09T11:30", "2027-01-09T12:30"]], []],
    ["spanning two parts, enough in each", [["2027-01-09T10:30", "2027-01-09T14:00"]], ["morning", "afternoon"]],
    ["late night after the evening ends", [["2027-01-09T22:00", "2027-01-09T23:59"]], []],
  ])("%s", (_name, spans, want) => {
    const intervals = spans.map(([a, b]) => ({ start: at(a), end: at(b) }));
    expect(partsBusy("2027-01-09", intervals, config)).toEqual(want);
  });

  it("uses local time across daylight saving (July is UTC-7)", () => {
    const start = new Date("2027-07-10T13:00:00-07:00");
    expect(partsBusy("2027-07-10", [{ start, end: new Date(start.getTime() + 2 * 3_600_000) }], config)).toEqual(["afternoon"]);
  });

  it("busyDays spreads a multi-day trip over each day and skips free days", () => {
    const days = busyDays([{ start: at("2027-01-09T00:00"), end: at("2027-01-11T00:00") }], "2027-01-08", "2027-01-12", config);
    expect([...days.keys()]).toEqual(["2027-01-09", "2027-01-10"]);
  });
});

describe("blocks: when busy parts rule a pro out", () => {
  it.each([
    [["afternoon"], "afternoon", true],
    [["afternoon"], "morning", false],
    [["morning", "afternoon", "evening"], "evening", true],
    [["morning"], null, false],
    [["morning", "afternoon", "evening"], null, true],
    [[], "morning", false],
  ])("busy %j, party %s → %s", (parts, time, want) => {
    expect(blocks(parts, time)).toBe(want);
  });
});

describe("checkDay", () => {
  const today = "2027-01-05";
  it("takes today and later, up to horizon_days ahead", () => {
    expect(checkDay("2027-01-05", today, config)).toEqual({ ok: true, value: "2027-01-05" });
    expect(checkDay("2027-01-04", today, config)).toEqual({ ok: false, reason: "That day has passed." });
    expect(checkDay("2028-01-05", today, config).ok).toBe(false);
  });
  it.each(["", "tomorrow", "2027-13-40", 20270105, null])("refuses %j", (d) => {
    expect(checkDay(d, today, config).ok).toBe(false);
  });
});

it("partsWords reads naturally", () => {
  expect(partsWords(["evening", "morning"])).toBe("Busy in the morning and the evening");
  expect(partsWords(["morning", "afternoon", "evening"])).toBe("Busy all day");
  expect(partsWords(["afternoon"])).toBe("Busy in the afternoon");
});

describe("Google Calendar", () => {
  const key = randomBytes(32);

  it("seals the refresh token (AES-GCM): round trip, unreadable, tamper refused", () => {
    const sealed = encryptToken(key, "1//refresh-token-value");
    expect(sealed).not.toContain("refresh");
    expect(decryptToken(key, sealed)).toBe("1//refresh-token-value");
    expect(encryptToken(key, "same")).not.toBe(encryptToken(key, "same"));
    const parts = sealed.split(".");
    parts[3] = Buffer.from("x".repeat(20)).toString("base64url");
    expect(() => decryptToken(key, parts.join("."))).toThrow();
    expect(() => decryptToken(randomBytes(32), sealed)).toThrow();
  });

  it("is off until all three keys are set; a short key is refused", () => {
    expect(googleSetup({}, "https://mastipop.com")).toBeNull();
    expect(googleSetup({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" }, "https://mastipop.com")).toBeNull();
    expect(() => googleSetup({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", CALENDAR_TOKEN_KEY: "c2hvcnQ=" }, "https://mastipop.com")).toThrow(/32 random bytes/);
    const g = googleSetup({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", CALENDAR_TOKEN_KEY: key.toString("base64") }, "https://mastipop.com/");
    expect(g?.redirectUri).toBe("https://mastipop.com/pro/calendar/google/callback");
  });

  it("asks Google for busy times only, offline, with the state", () => {
    const g = googleSetup({ GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "b", CALENDAR_TOKEN_KEY: key.toString("base64") }, "https://mastipop.com")!;
    const u = new URL(authUrl(g, "st4te"));
    expect(u.origin).toBe("https://accounts.google.com");
    expect(u.searchParams.get("scope")).toBe(GOOGLE_SCOPE);
    expect(GOOGLE_SCOPE).toBe("https://www.googleapis.com/auth/calendar.freebusy");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("state")).toBe("st4te");
    expect(u.searchParams.get("client_id")).toBe("cid");
  });
});

describe("jobsFeed", () => {
  const job = (o: Partial<MyJob>): MyJob => ({
    id: "11111111-1111-1111-1111-111111111111",
    state: "BOOKED",
    status: "Booked",
    detail: "The family has booked. It's on.",
    date: "2027-01-09",
    timeOfDay: "afternoon",
    when: "",
    city: "Fremont",
    occasion: "Birthday",
    kids: 18,
    theme: "Jungle, safari",
    what: "Slime party",
    payCents: 30000,
    paidDirect: false,
    holdsDate: true,
    ...o,
  });
  const now = new Date("2027-01-01T00:00:00Z");

  it("a booked afternoon party: timed in local hours, confirmed, escaped, CRLF", () => {
    const ics = jobsFeed([job({})], config, "https://mastipop.com", now);
    const text = ics.replace(/\r\n /g, "");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20270109T200000Z"); // 12:00 in Los Angeles
    expect(ics).toContain("DTEND:20270110T010000Z"); // 17:00
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics).toContain("SUMMARY:MastiPop birthday\\, Slime party");
    expect(text).toContain("Theme: Jungle\\, safari");
    expect(ics).toContain("LOCATION:Fremont");
    expect(ics).toContain("UID:11111111-1111-1111-1111-111111111111@mastipop.com");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });

  it("asked and held jobs are tentative; no time of day is all day; cancelled and undated jobs are left out", () => {
    const ics = jobsFeed(
      [job({ state: "HELD", status: "You said yes", timeOfDay: null }), job({ id: "x2", state: "CANCELLED", holdsDate: false }), job({ id: "x3", date: null })],
      config,
      "https://mastipop.com",
      now,
    );
    expect(ics).toContain("STATUS:TENTATIVE");
    expect(ics).toContain("SUMMARY:You said yes: MastiPop birthday");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270109");
    expect(ics).toContain("DTEND;VALUE=DATE:20270110");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });
});
