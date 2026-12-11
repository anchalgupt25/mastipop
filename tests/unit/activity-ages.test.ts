// Activity ages (flow 05 step 1d, decisions 2026-12-11): per activity, the youngest safe age and the
// ages it suits best. Code checks every range; Mia only asks and says it back.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import {
  AGE_STEPS,
  activitiesToAge,
  ageLabel,
  agesNudge,
  checkActivityAges,
  describeAges,
  nextActivityForAges,
  clampRange,
} from "@/vendor/activity-ages";
import { emptyProfile, openingAnswered, type VendorProfile } from "@/vendor/profile";
import { nextVendorStep } from "@/vendor/steps";
import { stageFor } from "@/vendor/stages";

const prof = (over: Partial<VendorProfile>): VendorProfile => ({ ...emptyProfile("v1"), ...openingAnswered(["activities"]), categories: ["activities"], categoriesConfirmed: true, ...over });

describe("age labels", () => {
  it.each([
    [0, "Under 1"],
    [1, "1"],
    [5, "5"],
    [11, "11"],
    [12, "12+"],
  ])("%i reads %s", (n, label) => expect(ageLabel(n)).toBe(label));

  it("offers every step from under 1 to 12+", () => {
    expect(AGE_STEPS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});

describe("checkActivityAges", () => {
  it.each([
    ["a usual range", { safeMin: 4, bestMin: 5, bestMax: 9 }, true],
    ["best starts at the safe age", { safeMin: 3, bestMin: 3, bestMax: 6 }, true],
    ["one best age", { safeMin: 2, bestMin: 4, bestMax: 4 }, true],
    ["under 1 to 12+", { safeMin: 0, bestMin: 0, bestMax: 12 }, true],
    ["best starts below the safe age", { safeMin: 4, bestMin: 3, bestMax: 8 }, false],
    ["best ends before it starts", { safeMin: 2, bestMin: 6, bestMax: 5 }, false],
    ["above 12+", { safeMin: 2, bestMin: 3, bestMax: 13 }, false],
    ["below under 1", { safeMin: -1, bestMin: 3, bestMax: 5 }, false],
    ["not a whole number", { safeMin: 2.5, bestMin: 3, bestMax: 5 }, false],
    ["missing a value", { safeMin: 2, bestMin: 3 }, false],
    ["text instead of a number", { safeMin: "4", bestMin: 5, bestMax: 9 }, false],
  ])("%s", (_n, input, ok) => {
    const r = checkActivityAges(input);
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.reason).toMatch(/\S/);
  });

  it("names the rule when the best range starts too young", () => {
    const r = checkActivityAges({ safeMin: 4, bestMin: 3, bestMax: 8 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/can't start below the youngest safe age/);
  });
});

describe("clampRange (the steppers keep the range valid as they tap)", () => {
  it("raising the safe age lifts the best range with it", () => {
    expect(clampRange({ safeMin: 6, bestMin: 4, bestMax: 5 })).toEqual({ safeMin: 6, bestMin: 6, bestMax: 6 });
  });
  it("leaves a valid range alone", () => {
    expect(clampRange({ safeMin: 3, bestMin: 4, bestMax: 8 })).toEqual({ safeMin: 3, bestMin: 4, bestMax: 8 });
  });
  it("keeps every value inside under 1 to 12+", () => {
    expect(clampRange({ safeMin: 14, bestMin: -2, bestMax: 20 })).toEqual({ safeMin: 12, bestMin: 12, bestMax: 12 });
  });
});

describe("describeAges", () => {
  it.each([
    [{ safeMin: 4, bestMin: 5, bestMax: 9 }, "Safe from 4. Best for 5 to 9."],
    [{ safeMin: 0, bestMin: 1, bestMax: 3 }, "Safe from under 1. Best for 1 to 3."],
    [{ safeMin: 6, bestMin: 8, bestMax: 12 }, "Safe from 6. Best for 8 to 12+."],
    [{ safeMin: 3, bestMin: 4, bestMax: 4 }, "Safe from 3. Best for age 4."],
    [{ safeMin: 12, bestMin: 12, bestMax: 12 }, "Safe from 12+. Best for 12+."],
  ])("%o", (a, words) => expect(describeAges(a)).toBe(words));
});

describe("which activities get asked", () => {
  it("every activity they've done, their own words too, in the order they gave them", () => {
    const p = prof({ specialties: { activities: ["slime", "magic", "Bollywood dance"] } });
    expect(activitiesToAge(p).map((a) => a.key)).toEqual(["slime", "magic", "Bollywood dance"]);
    expect(activitiesToAge(p).map((a) => a.label)).toEqual(["Slime making", "Magic shows", "Bollywood dance"]);
  });

  it("not things they'd only love to try", () => {
    const p = prof({ specialties: { activities: ["slime"] }, wantToTry: { activities: ["henna"] } });
    expect(activitiesToAge(p).map((a) => a.key)).toEqual(["slime"]);
  });

  it("none when they don't do activities", () => {
    expect(activitiesToAge(prof({ categories: ["decor"], specialties: { decor: ["backdrops"] } }))).toEqual([]);
  });

  it("the next one is the first with no answer yet; a skipped one isn't asked again", () => {
    const p = prof({ specialties: { activities: ["slime", "magic", "henna"] }, activityAges: { slime: { safeMin: 4, bestMin: 5, bestMax: 9 }, magic: null } });
    expect(nextActivityForAges(p)?.key).toBe("henna");
  });
});

describe("the nudge for pros who run several activities", () => {
  it("is said when there are two or more, with the reason", () => {
    expect(agesNudge(2)).toMatch(/2-year-old/);
    expect(agesNudge(2)).toMatch(/5-year-old/);
    expect(agesNudge(4)).not.toMatch(/!/);
  });
  it("isn't said for one activity", () => {
    expect(agesNudge(1)).toBeNull();
    expect(agesNudge(0)).toBeNull();
  });
});

describe("step 1d in the sign-up order", () => {
  it("comes right after the activities question, one activity at a time", () => {
    const p = prof({ specialties: { activities: ["slime", "magic"] }, eventsDone: null });
    const s = nextVendorStep(p, config);
    expect(s.id).toBe("1d");
    expect(s.widget).toBe("activity_ages");
    expect(s.variant).toBe("slime");
    expect(s.fields).toEqual([]);
    expect(s.question).toMatch(/slime making/i);
    expect(s.question).toMatch(/2-year-old/);
  });

  it("comes before another area's 1b question", () => {
    const p = prof({ categories: ["activities", "decor"], specialties: { activities: ["slime"] }, specialtiesConfirmed: ["activities"], eventsDone: null });
    expect(nextVendorStep(p, config).id).toBe("1d");
  });

  it("asks the next activity after one is answered, without the nudge again", () => {
    const p = prof({ specialties: { activities: ["slime", "magic"] }, activityAges: { slime: { safeMin: 4, bestMin: 5, bestMax: 9 } }, eventsDone: null });
    const s = nextVendorStep(p, config);
    expect(s.variant).toBe("magic");
    expect(s.question).toMatch(/magic shows/i);
    expect(s.question).not.toMatch(/2-year-old/);
  });

  it("moves on once every activity is answered or skipped", () => {
    const p = prof({ specialties: { activities: ["slime", "magic"] }, activityAges: { slime: { safeMin: 4, bestMin: 5, bestMax: 9 }, magic: null }, eventsDone: null });
    expect(nextVendorStep(p, config).id).toBe("1c");
  });

  it("isn't asked when they picked no activities (Not sure yet)", () => {
    const p = prof({ specialties: { activities: [] }, eventsDone: null });
    expect(nextVendorStep(p, config).id).toBe("1c");
  });

  it("belongs to the About you stage", () => {
    expect(stageFor("1d")).toMatchObject({ kind: "step", n: 1 });
  });
});
