// save_answer checks every value; a rejected value comes back with a reason Mia can say.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { validateAnswer } from "@/intake/fields";

const today = "2026-11-12";
const v = (field: string, value: unknown) => validateAnswer(field, value, { today, config });

describe("validateAnswer", () => {
  it("accepts a 5-digit ZIP and rejects anything else", () => {
    expect(v("zip", "94538")).toEqual({ ok: true, value: "94538" });
    expect(v("zip", "9453")).toMatchObject({ ok: false, reason: expect.stringMatching(/5-digit/) });
  });

  it(`needs ${config.timers.min_notice_days} days' notice for the party date (from config)`, () => {
    expect(v("date", "2026-11-26")).toEqual({ ok: true, value: "2026-11-26" });
    expect(v("date", "2026-11-25")).toMatchObject({ ok: false, reason: expect.stringMatching(new RegExp(`${config.timers.min_notice_days} days`)) });
    expect(v("date", "2026-10-01")).toMatchObject({ ok: false });
    expect(v("date", "next Saturday")).toMatchObject({ ok: false });
  });

  it("occasion is birthday, baby shower or other", () => {
    expect(v("occasion", "baby_shower").ok).toBe(true);
    expect(v("occasion", "wedding").ok).toBe(false);
  });

  it("guest counts are whole numbers in a sensible range", () => {
    expect(v("kids", 15)).toEqual({ ok: true, value: 15 });
    expect(v("kids", -1).ok).toBe(false);
    expect(v("kids", 2.5).ok).toBe(false);
    expect(v("adults", 400).ok).toBe(false);
  });

  it("allows one or two children's names (twins, joint parties)", () => {
    expect(v("child", { names: ["Aarav", "Anya"], age_turning: 4 }).ok).toBe(true);
    expect(v("child", { names: ["A", "B", "C"] }).ok).toBe(false);
  });

  it("gender is optional and never required", () => {
    expect(v("child", { names: ["Myra"], age_turning: 5 }).ok).toBe(true);
    expect(v("child", { names: ["Myra"], gender: "girl" }).ok).toBe(true);
    expect(v("child", { names: ["Myra"], gender: "other" }).ok).toBe(false);
  });

  it("priorities: a wish per known category, rating 1–5", () => {
    expect(v("priorities", { decor: { wish: "must_have", rating: 5 }, rentals: { wish: "dont_want" } }).ok).toBe(true);
    expect(v("priorities", { catering: { wish: "must_have" } }).ok).toBe(false);
    expect(v("priorities", { decor: { wish: "must_have", rating: 6 } }).ok).toBe(false);
  });

  it("budget is integer cents and positive", () => {
    expect(v("budget_cents", 150000)).toEqual({ ok: true, value: 150000 });
    expect(v("budget_cents", 1500.5).ok).toBe(false);
    expect(v("budget_cents", 0).ok).toBe(false);
  });

  it("return gifts: theme-based, generic or 'I'll buy them'", () => {
    expect(v("return_gifts", { style: "host_buys" }).ok).toBe(true);
    expect(v("return_gifts", { style: "theme", per_gift_budget_cents: 500 }).ok).toBe(true);
    expect(v("return_gifts", { style: "fancy" }).ok).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(v("vendor_name", "Priya's Balloons")).toMatchObject({ ok: false, reason: expect.stringMatching(/unknown/) });
  });
});

describe("cake and activity answers", () => {
  const ctx = { today: "2026-11-12", config };
  it("cake: a style, optional flavours and diet needs", () => {
    expect(validateAnswer("cake", { style: "theme", flavours: ["chocolate", "fruit"], diet: ["eggless"] }, ctx).ok).toBe(true);
    expect(validateAnswer("cake", { style: "own" }, ctx).ok).toBe(true);
    expect(validateAnswer("cake", { style: "giant" }, ctx).ok).toBe(false);
    expect(validateAnswer("cake", { style: "simple", diet: ["keto-ish"] }, ctx).ok).toBe(false);
  });
  it("activities: 1 to 3 ranked choices, each from the list, Mia or the parent", () => {
    const one = { name: "Storytelling with props", source: "list", id: "storytelling" };
    expect(validateAnswer("activities", { ranked: [one] }, ctx).ok).toBe(true);
    expect(validateAnswer("activities", { ranked: [one, { name: "Build a plush reading buddy", source: "mia" }, { name: "Puppet theatre", source: "host" }] }, ctx).ok).toBe(true);
    expect(validateAnswer("activities", { ranked: [] }, ctx).ok).toBe(false);
    expect(validateAnswer("activities", { ranked: Array(7).fill(one) }, ctx).ok).toBe(false);
  });
  it("a co-decider's WhatsApp is stored with its country code", () => {
    expect(validateAnswer("people", { name: "Arpit", whatsapp: "+16505550100" }, ctx).ok).toBe(true);
    expect(validateAnswer("people", { name: "Arpit", whatsapp: "+919876543210" }, ctx).ok).toBe(true);
    expect(validateAnswer("people", { name: "Arpit", whatsapp: "6505550100" }, ctx).ok).toBe(false);
  });
});
