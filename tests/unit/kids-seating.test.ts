// Kids' tables and chairs (flow 05 step 1t, founder 2026-12-11): activity pros say whether they can bring
// seating when the venue has none, and whether that costs more. If it does, each activity price keeps
// both: the price with the venue's seating, and the extra when the pro brings it. Code checks the money.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { checkSeatingExtra, describeSeating, seatingExtraMissing, seatingNeedsExtra } from "@/vendor/kids-seating";
import { emptyProfile, openingAnswered, type PackageView, type VendorProfile } from "@/vendor/profile";
import { checkPackage, describePrice } from "@/vendor/rate-card";
import { nextVendorStep } from "@/vendor/steps";
import { stageFor } from "@/vendor/stages";

const prof = (over: Partial<VendorProfile>): VendorProfile => ({
  ...emptyProfile("v1"),
  ...openingAnswered(["activities"]),
  categories: ["activities"],
  categoriesConfirmed: true,
  specialties: { activities: ["slime"] },
  activityAges: { slime: { safeMin: 4, bestMin: 5, bestMax: 9 } },
  ...over,
});
const pkg = (over: Partial<PackageView> = {}): PackageView => ({ id: "k", category: "activities", name: "Slime party", priceRule: "flat", baseCents: 30000, capKids: 15, confirmed: true, ...over });

describe("step 1t in the sign-up order", () => {
  it("comes once for the activities area, after the ages", () => {
    const s = nextVendorStep(prof({ kidsSeating: null, eventsDone: null }), config);
    expect(s).toMatchObject({ id: "1t", widget: "kids_seating", variant: "brings", fields: [] });
    expect(s.question).toMatch(/kids' tables and chairs/);
  });

  it("not before the ages are done", () => {
    expect(nextVendorStep(prof({ activityAges: {}, kidsSeating: null }), config).id).toBe("1d");
  });

  it("asks about the price only after a Yes", () => {
    const s = nextVendorStep(prof({ kidsSeating: { brings: true, costsMore: null }, eventsDone: null }), config);
    expect(s).toMatchObject({ id: "1t", variant: "cost" });
    expect(s.question).toMatch(/change your price/);
  });

  it("moves on after a No, or a Yes with an answer on price", () => {
    expect(nextVendorStep(prof({ kidsSeating: { brings: false, costsMore: null }, eventsDone: null }), config).id).toBe("1c");
    expect(nextVendorStep(prof({ kidsSeating: { brings: true, costsMore: false }, eventsDone: null }), config).id).toBe("1c");
    expect(nextVendorStep(prof({ kidsSeating: { brings: true, costsMore: true }, eventsDone: null }), config).id).toBe("1c");
  });

  it("isn't asked of pros who don't do activities", () => {
    expect(nextVendorStep(prof({ categories: ["decor"], specialties: {}, kidsSeating: null, eventsDone: null }), config).id).toBe("1c");
  });

  it("belongs to the About you stage", () => {
    expect(stageFor("1t")).toMatchObject({ kind: "step", n: 1 });
  });
});

describe("when an activity price needs the seating extra", () => {
  it.each([
    ["brings, costs more", { brings: true, costsMore: true }, true],
    ["brings, same price", { brings: true, costsMore: false }, false],
    ["can't bring", { brings: false, costsMore: null }, false],
    ["not asked yet", null, false],
  ] as const)("%s", (_n, seating, needs) => {
    expect(seatingNeedsExtra(prof({ kidsSeating: seating }), "activities")).toBe(needs);
  });

  it("only for activities, not other areas", () => {
    expect(seatingNeedsExtra(prof({ categories: ["activities", "decor"], kidsSeating: { brings: true, costsMore: true } }), "decor")).toBe(false);
  });

  it("lists the activity prices still missing it", () => {
    const p = prof({ kidsSeating: { brings: true, costsMore: true }, packages: [pkg({ id: "a" }), pkg({ id: "b", seatingExtraCents: 5000 }), pkg({ id: "c", category: "decor" })] });
    expect(seatingExtraMissing(p).map((k) => k.id)).toEqual(["a"]);
  });
});

describe("checkSeatingExtra (integer cents above zero)", () => {
  it.each([
    [5000, true],
    [1, true],
    [0, false],
    [-100, false],
    [49.5, false],
    [null, false],
    ["50", false],
    [20_000_000, false],
  ])("%s", (v, ok) => expect(checkSeatingExtra(v).ok).toBe(ok));

  it("the package check takes it too", () => {
    expect(checkPackage({ name: "Slime", priceRule: "flat", baseCents: 30000, seatingExtraCents: 5000 }).ok).toBe(true);
    expect(checkPackage({ name: "Slime", priceRule: "flat", baseCents: 30000, seatingExtraCents: 0 }).ok).toBe(false);
  });
});

describe("both prices, in words (the quote stays exactly the pro's)", () => {
  it.each([
    [pkg({ seatingExtraCents: 5000 }), "$300 flat, up to 15 kids; $350 with kids' tables and chairs"],
    [pkg({ priceRule: "tiered", baseCents: 25000, capKids: 10, extraPerKidCents: 1500, seatingExtraCents: 4000 }), "$250 up to 10 kids, then $15 per extra kid; $40 more with kids' tables and chairs"],
    [pkg({ priceRule: "per_head", rateCents: 2500, baseCents: null, seatingExtraCents: 3000 }), "$25 per kid; $30 more with kids' tables and chairs"],
    [pkg({ seatingExtraCents: null }), "$300 flat, up to 15 kids"],
  ])("%#", (k, words) => expect(describePrice(k, "activities")).toBe(words));
});

describe("describeSeating", () => {
  it.each([
    [{ brings: true, costsMore: true }, "Can bring kids' tables and chairs, for an extra price"],
    [{ brings: true, costsMore: false }, "Can bring kids' tables and chairs, same price"],
    [{ brings: false, costsMore: null }, "Can't bring kids' tables and chairs: the venue needs them"],
    [null, "Not asked yet"],
  ] as const)("%o", (s, words) => expect(describeSeating(s)).toBe(words));
});
