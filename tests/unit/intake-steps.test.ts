// Flow 02 step order: code decides the next question with nextStep(brief).
import { describe, expect, it } from "vitest";
import { nextStep } from "@/intake/steps";
import { validateAnswer, type Brief } from "@/intake/fields";
import { config } from "@/config";

const noEmail = { hasEmail: false, earlySaveDone: false };
const step = (brief: Brief, ctx = noEmail) => nextStep(brief, ctx).id;

const throughStep3: Brief = {
  venue_status: "booked",
  venue: { address: "123 Main St, Fremont, CA 94538" },
  occasion: "birthday",
  date: "2027-01-16",
  time_of_day: "afternoon",
  kids: 15,
  adults: 20,
};

describe("venue first", () => {
  it("a new host is asked whether the venue is booked", () => {
    expect(step({})).toBe("1");
  });
  it("booked venue → asks where it is", () => {
    expect(step({ venue_status: "booked" })).toBe("1a");
  });
  it("not booked → ZIP, occasion, date and time of day", () => {
    expect(nextStep({ venue_status: "pending" }, noEmail)).toMatchObject({ id: "1b", fields: ["zip", "occasion", "date", "time_of_day", "venue_prefs"] });
  });
  it("not booked, details known → venue options", () => {
    expect(step({ venue_status: "pending", zip: "94538", occasion: "birthday", date: "2027-01-16", time_of_day: "morning", venue_prefs: { indoor_outdoor: "outdoor" } })).toBe("1c");
  });
  it("options shown, nothing picked → asks for the one they'd go for", () => {
    expect(step({ venue_status: "pending", zip: "94538", occasion: "birthday", date: "2027-01-16", time_of_day: "morning", venue_prefs: {}, venue_options_shown: true })).toBe("1d");
  });
  it("a tentative pick moves on (intake never waits for the booking)", () => {
    const b: Brief = { venue_status: "tentative", venue_pick: { name: "Central Park picnic area", source_url: "https://example.com" }, zip: "94538", occasion: "birthday", date: "2027-01-16", time_of_day: "morning", venue_prefs: {}, venue_options_shown: true };
    expect(step(b)).toBe("2b");
  });
});

describe("then the party", () => {
  it("booked venue → occasion, date and time", () => {
    expect(step({ venue_status: "booked", venue: { address: "x" } })).toBe("2");
  });
  it("early save is offered once, only without an email", () => {
    const b: Brief = { venue_status: "booked", venue: { address: "x" }, occasion: "birthday", date: "2027-01-16", time_of_day: "morning" };
    expect(step(b)).toBe("2b");
    expect(step(b, { hasEmail: false, earlySaveDone: true })).toBe("3");
    expect(step(b, { hasEmail: true, earlySaveDone: false })).toBe("3");
  });
  it("guests next", () => {
    expect(step({ venue_status: "booked", venue: { address: "x" }, occasion: "birthday", date: "2027-01-16", time_of_day: "morning", kids: 10 }, { hasEmail: true, earlySaveDone: false })).toBe("3");
  });
});

describe("theme and ideas", () => {
  const ctx = { hasEmail: true, earlySaveDone: true };
  it("asks for a theme", () => {
    expect(step(throughStep3, ctx)).toBe("4");
  });
  it("wants ideas → age, gender (optional) and loves, then up to 5 themes", () => {
    expect(nextStep({ ...throughStep3, wants_theme_ideas: true }, ctx)).toMatchObject({ id: "4a" });
    // A baby shower has no birthday child: theme cards come straight away.
    expect(nextStep({ ...throughStep3, occasion: "baby_shower", wants_theme_ideas: true }, ctx)).toMatchObject({ id: "4a", fields: ["theme"], widget: "theme_ideas" });
  });
  it("theme known → asks what the child is into", () => {
    expect(nextStep({ ...throughStep3, theme: "Jungle safari", child: { names: ["Myra"], age_turning: 5 } }, ctx)).toMatchObject({ id: "5", audience: "child" });
  });
  it("1st and 2nd birthdays and baby showers ask the parents instead", () => {
    expect(nextStep({ ...throughStep3, theme: "ONE-derland", child: { names: ["Aarav"], age_turning: 1 } }, ctx)).toMatchObject({ id: "5", audience: "parents" });
    expect(nextStep({ ...throughStep3, occasion: "baby_shower", theme: "Baby in bloom" }, ctx)).toMatchObject({ id: "5", audience: "parents" });
  });
});

describe("priorities before budget", () => {
  const ctx = { hasEmail: true, earlySaveDone: true };
  const withIdeas: Brief = { ...throughStep3, theme: "Jungle safari", child: { names: ["Myra"], age_turning: 5 }, ideas: { text: "animals, green", source: "host" } };

  it("never asks the budget before priorities", () => {
    expect(step(withIdeas, ctx)).toBe("6");
  });
  it("return gifts after priorities", () => {
    expect(step({ ...withIdeas, priorities: { decor: { wish: "must_have", rating: 5 } } }, ctx)).toBe("6a");
  });
  it("skips the return-gift question if they don't want return gifts", () => {
    expect(step({ ...withIdeas, priorities: { return_gifts: { wish: "dont_want" } } }, ctx)).toBe("6d");
  });
  it("then budget, ages, memory, details, people, summary", () => {
    let b: Brief = { ...withIdeas, priorities: { decor: { wish: "must_have" } }, return_gifts: { style: "theme" } };
    expect(step(b, ctx)).toBe("6d");
    b = { ...b, glam: { wanted: false } };
    expect(step(b, ctx)).toBe("7");
    b = { ...b, budget_cents: 150000, budget_firm: true };
    expect(step(b, ctx)).toBe("8");
    b = { ...b, kids_ages: ["4-6"] };
    expect(step(b, ctx)).toBe("10");
    b = { ...b, what_kids_remember: "the magician" };
    expect(step(b, ctx)).toBe("11");
    b = { ...b, details: { allergens: ["peanut"] } };
    expect(step(b, ctx)).toBe("12");
    b = { ...b, people: { just_me: true } };
    expect(step(b, ctx)).toBe("13");
  });
  it("baby showers skip the kids' ages question", () => {
    const b: Brief = { ...withIdeas, occasion: "baby_shower", priorities: { decor: { wish: "must_have" } }, return_gifts: { style: "generic" }, glam: { wanted: false }, budget_cents: 100000, budget_firm: false };
    expect(step(b, ctx)).toBe("10");
  });
});

describe("cake and activities (founder, Nov 12)", () => {
  const ctx = { hasEmail: true, earlySaveDone: true };
  const base: Brief = { ...throughStep3, theme: "Storybook and fairy tales", child: { names: ["Adu"], age_turning: 5 }, loves: ["books"] };

  it("asks about the cake right after priorities when cake is wanted", () => {
    expect(nextStep({ ...base, priorities: { cake: { wish: "must_have" } } }, ctx)).toMatchObject({ id: "6b", fields: ["cake"], widget: "cake" });
    expect(step({ ...base, priorities: { cake: { wish: "nice_to_have" } } }, ctx)).toBe("6b");
  });
  it("then ranked activities when activities are wanted", () => {
    const b: Brief = { ...base, priorities: { cake: { wish: "must_have" }, activities: { wish: "must_have" } }, cake: { style: "theme", flavours: ["chocolate"], diet: ["eggless"] } };
    expect(nextStep(b, ctx)).toMatchObject({ id: "6c", fields: ["activities"], widget: "activity_ideas" });
  });
  it("then return gifts", () => {
    const b: Brief = {
      ...base,
      priorities: { cake: { wish: "must_have" }, activities: { wish: "nice_to_have" } },
      cake: { style: "simple" },
      activities: { ranked: [{ name: "Storytelling with props", source: "list" }] },
    };
    expect(step(b, ctx)).toBe("6a");
  });
  it("skips cake and activities when they're not wanted or not mentioned", () => {
    expect(step({ ...base, priorities: { cake: { wish: "dont_want" }, activities: { wish: "dont_care" } } }, ctx)).toBe("6a");
    expect(step({ ...base, priorities: { decor: { wish: "must_have" } } }, ctx)).toBe("6a");
  });
});

describe("'not sure yet'", () => {
  it("a skipped question moves on and is not asked again before the summary", () => {
    expect(step({ venue_status: "booked", venue: { address: "x" }, skipped: ["occasion", "date", "time_of_day"] }, { hasEmail: true, earlySaveDone: true })).toBe("3");
  });
});

describe("makeup and hair (step 6d, decisions 2026-12-07)", () => {
  const ctx = { hasEmail: true, earlySaveDone: true };
  const b: Brief = { ...throughStep3, theme: "Jungle", loves: ["animals"], priorities: { decor: { wish: "must_have" } }, return_gifts: { style: "generic" } };

  it("after return gifts, asks whether anyone wants party makeup or hair, done at the pro's place before the party", () => {
    const s = nextStep(b, ctx);
    expect(s).toMatchObject({ id: "6d", fields: ["glam"], widget: "glam" });
    expect(s.question).toMatch(/at the pro's place in their city, before the party/);
    expect(nextStep({ ...b, occasion: "baby_shower" }, ctx).question).toMatch(/mom-to-be/);
  });
  it("then the budget, whether they said no, yes, or not sure yet", () => {
    expect(step({ ...b, glam: { wanted: false } }, ctx)).toBe("7");
    expect(step({ ...b, glam: { wanted: true, services: ["makeup", "hair"], people: 3, for: ["mom", "family"] } }, ctx)).toBe("7");
    expect(step({ ...b, skipped: ["glam"] }, ctx)).toBe("7");
  });
  it("checks the answer: which services, how many, and for whom", () => {
    const v = (value: unknown) => validateAnswer("glam", value, { today: "2027-01-01", config });
    expect(v({ wanted: true, services: ["makeup"], people: 2, for: ["mom"] }).ok).toBe(true);
    expect(v({ wanted: false }).ok).toBe(true);
    expect(v({ wanted: true, services: [], people: 2, for: ["mom"] })).toMatchObject({ ok: false, reason: "Makeup, hair or both?" });
    expect(v({ wanted: true, services: ["makeup"], people: 0, for: ["mom"] })).toMatchObject({ ok: false, reason: "For how many people?" });
    expect(v({ wanted: true, services: ["nails"], people: 1, for: ["mom"] }).ok).toBe(false);
  });
  it("makeup and hair are not one of the six priorities", () => {
    expect(validateAnswer("priorities", { makeup: { wish: "must_have" } }, { today: "2027-01-01", config }).ok).toBe(false);
  });
});
