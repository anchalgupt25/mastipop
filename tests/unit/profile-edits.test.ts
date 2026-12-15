// My profile (flow 05, founder 2026-12-14): pros see and edit their profile any time. Once approved, each
// change waits for the founder and clients keep seeing the approved version. Code checks every change.
import { describe, expect, it } from "vitest";
import { changeLabel, changeWords, checkChange, editMode, parseChange, PROFILE_FIELDS } from "@/vendor/profile-edits";
import { emptyProfile, openingAnswered, type PackageView, type VendorProfile } from "@/vendor/profile";

const pkg = (over: Partial<PackageView> = {}): PackageView => ({ id: "k1", category: "activities", name: "Slime party", priceRule: "flat", baseCents: 30000, capKids: 15, confirmed: true, ...over });
const prof = (over: Partial<VendorProfile> = {}): VendorProfile => ({
  ...emptyProfile("v1"),
  ...openingAnswered(["activities"]),
  state: "APPROVED",
  categories: ["activities"],
  categoriesConfirmed: true,
  specialties: { activities: ["slime", "my own magic show"] },
  activityAges: { slime: { safeMin: 4, bestMin: 5, bestMax: 9 } },
  kidsSeating: { brings: false, costsMore: null },
  displayName: "Priya",
  bio: "Slime parties for little scientists.",
  packages: [pkg(), pkg({ id: "k2", name: "Games hour", priceRule: "hourly", baseCents: null, rateCents: 8000, minHours: 1 })],
  ...over,
});

describe("when a change goes live (editMode)", () => {
  it.each([
    ["STARTED", "direct"],
    ["PROFILE_DRAFT", "direct"],
    ["TERMS_ACCEPTED", "direct"],
    ["NEEDS_INFO", "noted"],
    ["IN_REVIEW", "noted"],
    ["APPROVED", "review"],
    ["ACTIVE", "review"],
    ["PRE_VETTED", "locked"],
    ["DECLINED", "locked"],
  ])("%s → %s", (state, mode) => {
    expect(editMode(state)).toBe(mode);
  });

  it("a removed pro can't change anything", () => {
    expect(editMode("APPROVED", true)).toBe("locked");
  });
});

describe("checking a change (nothing is written)", () => {
  it("a field is checked like at sign-up, and keeps the live value as 'was'", () => {
    const r = checkChange(prof(), { kind: "field", field: "bio", value: "Slime and science parties." });
    expect(r).toMatchObject({ ok: true, value: { kind: "field", target: "bio", proposed: "Slime and science parties.", previous: "Slime parties for little scientists." } });
    expect(checkChange(prof(), { kind: "field", field: "bio", value: "x".repeat(401) })).toMatchObject({ ok: false, reason: expect.stringMatching(/400/) });
  });

  it("only My profile fields: legal name, phone, email and Zelle go through the team", () => {
    expect(PROFILE_FIELDS).not.toContain("legal_name");
    const r = checkChange(prof(), { kind: "field", field: "legal_name" as never, value: "Someone Else" });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/Write to the team/) });
  });

  it("specialties keep the pro's own words and drop unknown ids", () => {
    const r = checkChange(prof(), { kind: "specialties", chip: "activities", picked: ["slime", "face_painting", "nope"], wantToTry: ["slime", "magic"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const v = r.value.proposed as { items: string[]; wantToTry: string[] };
    expect(v.items).toContain("my own magic show");
    expect(v.items).not.toContain("nope");
    expect(v.wantToTry).not.toContain("slime"); // already done, so not "would love to try"
  });

  it("ages must be in range and for an activity they run", () => {
    expect(checkChange(prof(), { kind: "activity_ages", activity: "slime", ages: { safeMin: 5, bestMin: 4, bestMax: 9 } })).toMatchObject({ ok: false, reason: expect.stringMatching(/can't start below/) });
    expect(checkChange(prof(), { kind: "activity_ages", activity: "bubbles", ages: null })).toMatchObject({ ok: false });
    expect(checkChange(prof(), { kind: "activity_ages", activity: "slime", ages: { safeMin: 3, bestMin: 4, bestMax: 8 } })).toMatchObject({ ok: true });
  });

  it("seating that costs more needs the extra on every activity price", () => {
    const missing = checkChange(prof(), { kind: "kids_seating", brings: true, costsMore: true, extras: { k1: 5000 } });
    expect(missing).toMatchObject({ ok: false, reason: expect.stringMatching(/Games hour/) });
    const r = checkChange(prof(), { kind: "kids_seating", brings: true, costsMore: true, extras: { k1: 5000, k2: 2500 } });
    expect(r).toMatchObject({ ok: true, value: { proposed: { brings: true, costsMore: true, extras: { k1: 5000, k2: 2500 } } } });
    expect(checkChange(prof(), { kind: "kids_seating", brings: true, costsMore: true, extras: { k1: -1, k2: 2500 } })).toMatchObject({ ok: false });
  });

  it("seating at the same price, or not at all, carries no extras", () => {
    const r = checkChange(prof(), { kind: "kids_seating", brings: true, costsMore: false, extras: { k1: 5000 } });
    expect(r).toMatchObject({ ok: true, value: { proposed: { brings: true, costsMore: false, extras: {} } } });
  });

  it("a price is checked in cents like at sign-up", () => {
    expect(checkChange(prof(), { kind: "package", input: { category: "activities", name: "Big slime", priceRule: "flat", baseCents: 0 } })).toMatchObject({ ok: false });
    const r = checkChange(prof(), { kind: "package", input: { packageId: "k1", category: "activities", name: "Slime party", priceRule: "flat", baseCents: 35000, capKids: 15 } });
    expect(r).toMatchObject({ ok: true, value: { kind: "package", target: "k1", proposed: { baseCents: 35000 }, previous: { baseCents: 30000 } } });
  });

  it("a new price gets its own target, so two new prices can wait side by side", () => {
    const a = checkChange(prof(), { kind: "package", input: { category: "activities", name: "A", priceRule: "flat", baseCents: 100 } });
    const b = checkChange(prof(), { kind: "package", input: { category: "activities", name: "B", priceRule: "flat", baseCents: 100 } });
    expect(a.ok && b.ok && a.value.target !== b.value.target && a.value.target.startsWith("new:")).toBe(true);
  });

  it("an activity price needs its seating extra when bringing seating costs more", () => {
    const p = prof({ kidsSeating: { brings: true, costsMore: true } });
    expect(checkChange(p, { kind: "package", input: { category: "activities", name: "Big slime", priceRule: "flat", baseCents: 40000 } })).toMatchObject({ ok: false, reason: expect.stringMatching(/tables and chairs/) });
    expect(checkChange(p, { kind: "package", input: { category: "activities", name: "Big slime", priceRule: "flat", baseCents: 40000, seatingExtraCents: 5000 } })).toMatchObject({ ok: true });
  });

  it("a price can't be changed for an area they don't do, or one that isn't theirs", () => {
    expect(checkChange(prof(), { kind: "package", input: { category: "decor", name: "Arch", priceRule: "flat", baseCents: 100 } })).toMatchObject({ ok: false });
    expect(checkChange(prof(), { kind: "package", input: { packageId: "someone-else", category: "activities", name: "A", priceRule: "flat", baseCents: 100 } })).toMatchObject({ ok: false });
  });

  it("removing the last confirmed price is refused, so clients can still book them", () => {
    const one = prof({ packages: [pkg()] });
    expect(checkChange(one, { kind: "package_remove", packageId: "k1" })).toMatchObject({ ok: false, reason: expect.stringMatching(/at least one price/) });
    expect(checkChange(prof(), { kind: "package_remove", packageId: "k1" })).toMatchObject({ ok: true });
  });

  it("links are checked to be what their box says", () => {
    expect(checkChange(prof(), { kind: "links", facebook: "not a page" })).toMatchObject({ ok: false });
    expect(checkChange(prof(), { kind: "links", instagram: "@priyaslime" })).toMatchObject({ ok: true, value: { proposed: { add: [{ kind: "instagram" }] } } });
  });
});

describe("in words for the pro and the founder", () => {
  it("names each change plainly", () => {
    expect(changeLabel("field", "bio", "x", "y")).toBe("About you");
    expect(changeLabel("package", "k1", { name: "Slime party" }, { name: "Slime party" })).toBe("Price: Slime party");
    expect(changeLabel("package", "new:1", { name: "Big slime" }, null)).toBe("New price: Big slime");
    expect(changeLabel("package_remove", "k1", { remove: true }, { name: "Games hour" })).toBe("Remove price: Games hour");
    expect(changeLabel("activity_ages", "slime", null, null)).toMatch(/^Ages: /);
  });

  it("says values the way the profile does", () => {
    expect(changeWords("field", "travel_fee_rule", { free_cities: ["Fremont"], fee_outside_cents: 2000 })).toBe("Free in Fremont, $20 outside");
    expect(changeWords("field", "travel_fee_rule", { fee_outside_cents: 0 })).toBe("No travel fee");
    expect(changeWords("field", "weekends", { sat: true, sun: false })).toBe("Saturdays");
    expect(changeWords("field", "bio", null)).toBe("Not set");
    expect(changeWords("activity_ages", "slime", { safeMin: 4, bestMin: 5, bestMax: 9 })).toBe("Safe from 4. Best for 5 to 9.");
    expect(changeWords("package", "k1", { category: "activities", name: "Slime party", priceRule: "flat", baseCents: 35000, seatingExtraCents: 5000 })).toMatch(/Slime party · \$350.*\$400 with kids' tables and chairs/);
  });
});

describe("a change from the browser (parseChange)", () => {
  it("lets only known shapes through", () => {
    expect(parseChange(null)).toBeNull();
    expect(parseChange({ kind: "approve_myself" })).toBeNull();
    expect(parseChange({ kind: "field", field: "legal_name", value: "x" })).toBeNull();
    expect(parseChange({ kind: "field", field: "zelle", value: "x" })).toBeNull();
    expect(parseChange({ kind: "package", input: "free" })).toBeNull();
    expect(parseChange({ kind: "field", field: "bio", value: "Hi" })).toEqual({ kind: "field", field: "bio", value: "Hi" });
  });

  it("keeps lists to strings and seating to true or false", () => {
    expect(parseChange({ kind: "specialties", chip: "activities", picked: ["slime", 4, { x: 1 }] })).toEqual({ kind: "specialties", chip: "activities", picked: ["slime"], wantToTry: [] });
    expect(parseChange({ kind: "kids_seating", brings: "yes", costsMore: "no" })).toMatchObject({ brings: false, costsMore: null });
  });
});
