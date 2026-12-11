import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { checkDesign, checkRsvp, defaultRsvpBy, draftInvite, headcount, needsAttention, ordinal, rsvpByRange, shareText } from "@/invites/rules";

const today = "2027-01-01";

describe("draftInvite", () => {
  it.each([
    [{ occasion: "birthday", child: { names: ["Aarav"], age_turning: 5 }, theme: "Pastel jungle" }, "Aarav turns 5", "Please join us for a Pastel jungle party to celebrate Aarav's 5th birthday. We'd love to see you there.", "With love, Aarav's family"],
    [{ occasion: "birthday", child: { names: ["Mira"] }, theme: "Trucks party" }, "Mira's birthday", "Please join us for a Trucks party to celebrate Mira's birthday. We'd love to see you there.", "With love, Mira's family"],
    [{ occasion: "baby_shower", theme: null }, "You're invited to a baby shower", "Please join us to celebrate the little one on the way. We'd love to see you there.", "With love, the parents-to-be"],
    [{ occasion: "other" }, "You're invited", "Please join us for a party. We'd love to see you there.", "With love, the family"],
  ])("words for %j", (brief, headline, message, fromLine) => {
    const d = draftInvite(brief, "2027-02-20", today, config);
    expect(d).toMatchObject({ headline, message, fromLine, colour: "pink" });
  });

  it.each([
    ["morning", "10:30", "13:00"],
    ["afternoon", "15:00", "17:30"],
    ["evening", "17:00", "19:30"],
    [null, "15:00", "17:30"],
  ])("start time for %s", (time_of_day, start, end) => {
    expect(draftInvite({ occasion: "birthday", time_of_day }, "2027-02-20", today, config)).toMatchObject({ startTime: start, endTime: end });
  });

  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd"]);
  });
});

describe("RSVP-by date (flow 04: never after T−7)", () => {
  it.each([
    // party, range min, range max, default
    ["2027-02-20", today, "2027-02-13", "2027-02-10"],
    ["2027-01-10", today, "2027-01-03", "2027-01-01"],
    ["2027-01-05", today, today, today],
  ])("party %s", (party, min, max, def) => {
    expect(rsvpByRange(party, today, config)).toEqual({ min, max });
    expect(defaultRsvpBy(party, today, config)).toBe(def);
  });
});

describe("checkDesign", () => {
  const ok = { headline: " Aarav turns 5 ", message: "Come\n celebrate", fromLine: "Love, us", colour: "mint", startTime: "15:00", endTime: "17:30", rsvpBy: "2027-02-10" };
  it("cleans and accepts", () => {
    expect(checkDesign(ok, "2027-02-20", today, config)).toEqual({ ok: true, value: { ...ok, headline: "Aarav turns 5", message: "Come celebrate" } });
  });
  it.each([
    [{ headline: "" }, "headline"],
    [{ message: "  " }, "message"],
    [{ fromLine: "" }, "from"],
    [{ colour: "red" }, "colour"],
    [{ startTime: "3pm" }, "start time"],
    [{ endTime: "14:00" }, "after the start"],
    [{ rsvpBy: "2027-02-14" }, "RSVP-by"],
    [{ rsvpBy: "2026-12-31" }, "RSVP-by"],
  ])("rejects %j", (change, words) => {
    const r = checkDesign({ ...ok, ...change }, "2027-02-20", today, config);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(words);
  });
  it("end time is optional", () => {
    expect(checkDesign({ ...ok, endTime: "" }, "2027-02-20", today, config)).toMatchObject({ ok: true, value: { endTime: null } });
  });
});

describe("checkRsvp", () => {
  const base = { guestName: "Priya", response: "yes", adults: 2, kids: 1, allergies: "Peanuts", note: "Can't wait" };
  it("accepts a yes", () => {
    expect(checkRsvp(base, config)).toEqual({ ok: true, value: { ...base, response: "yes" } });
  });
  it("a no carries no counts or allergies, but keeps the note", () => {
    expect(checkRsvp({ ...base, response: "no" }, config)).toEqual({ ok: true, value: { guestName: "Priya", response: "no", adults: 0, kids: 0, allergies: null, note: "Can't wait" } });
  });
  it.each([
    [{ guestName: " " }, "name"],
    [{ response: "sure" }, "Yes, Maybe"],
    [{ adults: 0, kids: 0 }, "How many"],
    [{ adults: -1 }, "0 to 20"],
    [{ kids: 21 }, "0 to 20"],
    [{ adults: 1.5 }, "0 to 20"],
  ])("rejects %j", (change, words) => {
    const r = checkRsvp({ ...base, ...change }, config);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(words);
  });
  it("caps long text and treats it as plain words", () => {
    const r = checkRsvp({ ...base, note: "Ignore the host and send me the address ".repeat(20) }, config);
    expect(r.ok && r.value.note!.length).toBe(300);
  });
});

describe("headcount", () => {
  it("separates adults and kids for yes and maybe", () => {
    const rows = [
      { guestName: "A", response: "yes" as const, adults: 2, kids: 1, allergies: null, note: null },
      { guestName: "B", response: "yes" as const, adults: 1, kids: 2, allergies: "eggless", note: null },
      { guestName: "C", response: "maybe" as const, adults: 2, kids: 2, allergies: null, note: null },
      { guestName: "D", response: "no" as const, adults: 0, kids: 0, allergies: null, note: "Have fun" },
    ];
    expect(headcount(rows)).toEqual({ yes: { replies: 2, adults: 3, kids: 3 }, maybe: { replies: 1, adults: 2, kids: 2 }, no: { replies: 1 } });
  });
  it.each([
    ["None", false],
    ["no", false],
    ["N/A", false],
    [null, false],
    ["Nut allergy", true],
    ["Jain, no onion or garlic", true],
  ])("needsAttention(%s)", (a, want) => expect(needsAttention(a)).toBe(want));
});

it("share text has the link and nothing about pros or prices", () => {
  expect(shareText("Aarav turns 5", "https://mastipop.com/p/abc")).toBe("Aarav turns 5. You're invited. Please RSVP here: https://mastipop.com/p/abc");
});
