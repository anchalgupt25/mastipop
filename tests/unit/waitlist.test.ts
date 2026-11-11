// docs/flows/01-waitlist-site.md: forms, source tracking, emails, analytics.
import { describe, expect, it } from "vitest";
import { parseWaitlistForm, detectSource } from "@/waitlist/schema";
import { waitlistEmail } from "@/waitlist/emails";
import { analyticsAllowed } from "@/analytics/policy";

function form(fields: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
}

describe("parent form", () => {
  const ok = { kind: "host", name: " Priya Sharma ", email: " Priya@Example.com ", city: "Fremont" };

  it("accepts name, email and city; trims and lower-cases the email", () => {
    const r = parseWaitlistForm(form(ok));
    expect(r).toMatchObject({ ok: true, entry: { kind: "host", name: "Priya Sharma", email: "priya@example.com", city: "Fremont", consentMarketing: false } });
  });

  it("party month and updates opt-in are optional", () => {
    const r = parseWaitlistForm(form({ ...ok, partyMonth: "2027-02", consentMarketing: "on" }));
    expect(r).toMatchObject({ ok: true, entry: { partyMonth: "2027-02", consentMarketing: true } });
  });

  it("a party month that has already passed is rejected", () => {
    const now = new Date("2026-11-10T20:00:00Z");
    const past = parseWaitlistForm(form({ ...ok, partyMonth: "2026-10" }), now);
    expect(past.ok).toBe(false);
    if (!past.ok) expect(past.errors.partyMonth).toMatch(/this month or later/);
    expect(parseWaitlistForm(form({ ...ok, partyMonth: "2026-11" }), now).ok).toBe(true);
  });

  it("party month comes from separate Month and Year dropdowns", () => {
    const now = new Date("2026-11-10T20:00:00Z");
    const r = parseWaitlistForm(form({ ...ok, partyMonthMonth: "03", partyMonthYear: "2027" }), now);
    expect(r).toMatchObject({ ok: true, entry: { partyMonth: "2027-03" } });
  });

  it("a month without a year (or a year without a month) asks for both", () => {
    const r = parseWaitlistForm(form({ ...ok, partyMonthMonth: "03" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.partyMonth).toMatch(/month and the year/);
    expect(parseWaitlistForm(form({ ...ok, partyMonthYear: "2027" })).ok).toBe(false);
  });

  it("a past month picked from the dropdowns is rejected", () => {
    const now = new Date("2026-11-10T20:00:00Z");
    expect(parseWaitlistForm(form({ ...ok, partyMonthMonth: "10", partyMonthYear: "2026" }), now).ok).toBe(false);
  });

  it("uses the Pacific month: Nov 30, 9 pm PT is still November", () => {
    const now = new Date("2026-12-01T05:00:00Z");
    expect(parseWaitlistForm(form({ ...ok, partyMonth: "2026-11" }), now).ok).toBe(true);
  });

  it("'Other' city keeps what they typed", () => {
    const r = parseWaitlistForm(form({ ...ok, city: "Other", cityOther: "Pleasanton" }));
    expect(r).toMatchObject({ ok: true, entry: { city: "Other", cityOther: "Pleasanton" } });
  });

  it.each(["", "priya", "priya@", "priya@example", "pri ya@example.com"])("rejects the email %j with an inline message", (email) => {
    const r = parseWaitlistForm(form({ ...ok, email }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.email).toMatch(/name@example\.com/);
  });

  it("asks for a name and a city", () => {
    const r = parseWaitlistForm(form({ kind: "host", email: "a@example.com" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["city", "name"]);
  });

  it("rejects a city that isn't one of the chips", () => {
    expect(parseWaitlistForm(form({ ...ok, city: "Paris" })).ok).toBe(false);
  });
});

describe("vendor form", () => {
  const ok = { kind: "vendor", name: "Meena", email: "meena@example.com", phone: "(408) 555-0199", categories: ["Balloons & decor", "Rentals"] };

  it("accepts the required fields and stores the phone as +1…", () => {
    const r = parseWaitlistForm(form(ok));
    expect(r).toMatchObject({ ok: true, entry: { kind: "vendor", phone: "+14085550199", categories: ["Balloons & decor", "Rentals"] } });
  });

  it("business name and Instagram/website are optional", () => {
    const r = parseWaitlistForm(form({ ...ok, businessName: "Petal & Pop", link: "@petalandpop" }));
    expect(r).toMatchObject({ ok: true, entry: { businessName: "Petal & Pop", link: "@petalandpop" } });
  });

  it("needs a phone number (we text vendors when sign-up opens)", () => {
    const r = parseWaitlistForm(form({ ...ok, phone: "" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.phone).toBeTruthy();
  });

  it("needs at least one thing they do", () => {
    const r = parseWaitlistForm(form({ ...ok, categories: [] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.categories).toBeTruthy();
  });

  it("doesn't offer food or venues (out of the alpha)", () => {
    expect(parseWaitlistForm(form({ ...ok, categories: ["Food & catering"] })).ok).toBe(false);
  });
});

describe("spam trap", () => {
  it("a filled hidden field is treated as a bot", () => {
    const r = parseWaitlistForm(form({ kind: "host", name: "Bot", email: "bot@example.com", city: "Fremont", website: "http://spam" }));
    expect(r).toEqual({ ok: false, bot: true, errors: {} });
  });
});

describe("where people came from", () => {
  it.each([
    [{ src: "talk-ghc" }, "qr"],
    [{ src: "qr-library" }, "qr"],
    [{ utm_source: "instagram" }, "social"],
    [{ src: "ig-bio" }, "social"],
    [{ utm_medium: "social", utm_source: "facebook" }, "social"],
    [{}, "direct"],
  ])("%j → %s", (params, source) => {
    expect(detectSource(params)).toBe(source);
  });

  it("keeps the raw tags as utm", () => {
    const r = parseWaitlistForm(form({ kind: "host", name: "A", email: "a@example.com", city: "Fremont", src: "talk-ghc", utm_campaign: "nov" }));
    expect(r).toMatchObject({ ok: true, entry: { source: "qr", utm: { src: "talk-ghc", utm_campaign: "nov" } } });
  });
});

describe("confirmation emails (docs/message-templates.md)", () => {
  it("parent", () => {
    const m = waitlistEmail({ kind: "host", name: "Priya" });
    expect(m).toMatchObject({ template: "waitlist_host", subject: "You're on the MastiPop list" });
    expect(m.body).toContain("Priya");
    expect(m.body).not.toMatch(/!.*!/s);
  });
  it("vendor", () => {
    expect(waitlistEmail({ kind: "vendor", name: "Meena" })).toMatchObject({ template: "waitlist_vendor", subject: "Thanks for your interest in MastiPop" });
  });
});

describe("analytics respects Do Not Track", () => {
  it.each([
    [{ doNotTrack: "1" }, false],
    [{ globalPrivacyControl: true }, false],
    [{ doNotTrack: "0" }, true],
    [{}, true],
  ])("%j → %s", (nav, allowed) => {
    expect(analyticsAllowed(nav)).toBe(allowed);
  });
});
