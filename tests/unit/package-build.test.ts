// Business-rules §1.4 (building the one package) and §1.7 P10–P11, as table-driven cases.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import type { Brief } from "@/intake/fields";
import { buildPackage, swapOption, type BuildContext, type Offer } from "@/package/build";

const ctx: BuildContext = { today: "2027-01-01", config };

let n = 0;
function offer(over: Partial<Offer> & Pick<Offer, "service">, pkg: Partial<Offer["pkg"]> = {}): Offer {
  n += 1;
  return {
    vendorId: `v${n}`,
    displayName: `Pro ${n}`,
    sample: false,
    bakerPermit: null,
    city: "Fremont",
    cities: ["Fremont", "Milpitas"],
    areaMiles: null,
    travelFeeRule: null,
    specialties: [],
    maxKids: null,
    leadTimeDays: null,
    foundingUntil: null,
    ...over,
    pkg: { id: `p${n}`, name: `Package ${n}`, includes: null, priceRule: "flat", baseCents: 30000, capKids: null, extraPerKidCents: null, rateCents: null, minHours: null, publicPriceCents: null, leadTimeDays: null, ...pkg },
  };
}

function brief(over: Partial<Brief> = {}): Brief {
  return {
    zip: "94538",
    occasion: "birthday",
    date: "2027-02-20",
    kids: 15,
    adults: 20,
    theme: "Jungle",
    budget_cents: 100000,
    budget_firm: false,
    priorities: { decor: { wish: "must_have" } },
    ...over,
  };
}

describe("founding pros in the package", () => {
  it("until their founding date, the pro's offer is their whole quote; after it, the usual commission", () => {
    const pro = (until: string | null) => offer({ service: "decor", foundingUntil: until }, { baseCents: 30000 });
    const line = (until: string | null) => {
      const r = buildPackage(brief(), [pro(until)], ctx);
      if (r.status !== "ok") throw new Error(r.status);
      return r.lines[0];
    };
    expect(line("2027-06-01")).toMatchObject({ hostLineCents: 30000, vendorOfferCents: 30000 });
    expect(line("2027-01-01")).toMatchObject({ hostLineCents: 30000, vendorOfferCents: 27000 });
    expect(line(null)).toMatchObject({ hostLineCents: 30000, vendorOfferCents: 27000 });
  });
});

describe("building the one package (§1.4)", () => {
  it("P10: a Class A cake is paid to the baker directly and left out of what MastiPop collects", () => {
    const offers = [
      offer({ service: "decor" }, { baseCents: 85000 }),
      offer({ service: "cake", bakerPermit: "cfo_class_a" }, { baseCents: 15000 }),
    ];
    const r = buildPackage(brief({ priorities: { decor: { wish: "must_have" }, cake: { wish: "must_have" } }, cake: { style: "theme" } }), offers, ctx);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.totalCents).toBe(100000);
    expect(r.paidDirectCents).toBe(15000);
    expect(r.collectedCents).toBe(85000);
    expect(r.feeCents).toBe(0);
    expect(r.lines.find((l) => l.area === "cake")?.paidDirect).toBe(true);
  });

  it("P11: a must-have above a firm budget builds no package and says by how much", () => {
    const offers = [offer({ service: "activity", specialties: ["magic"] }, { baseCents: 30000 })];
    const r = buildPackage(
      brief({ budget_cents: 25000, budget_firm: true, priorities: { activities: { wish: "must_have" } }, activities: { ranked: [{ name: "Magic show", id: "magic_show", source: "list" }] } }),
      offers,
      ctx,
    );
    expect(r).toMatchObject({ status: "over_budget", budgetCents: 25000, gapCents: 5000 });
  });

  it("never includes an area the host doesn't want or didn't ask for", () => {
    const offers = [offer({ service: "decor" }), offer({ service: "photography" }, { baseCents: 20000 }), offer({ service: "rental" }, { baseCents: 10000 })];
    const r = buildPackage(brief({ priorities: { decor: { wish: "must_have" }, photography: { wish: "dont_want" }, rentals: { wish: "dont_care" } } }), offers, ctx);
    expect(r.status === "ok" && r.lines.map((l) => l.area)).toEqual(["decor"]);
  });

  it("line price is the pro's quote rounded up to the dollar, and the total adds up", () => {
    const offers = [offer({ service: "decor" }, { baseCents: 29950 }), offer({ service: "photography" }, { priceRule: "hourly", rateCents: 12000, minHours: 1, baseCents: null })];
    const r = buildPackage(brief({ priorities: { decor: { wish: "must_have" }, photography: { wish: "nice_to_have" } } }), offers, ctx);
    if (r.status !== "ok") throw new Error(r.status);
    const decor = r.lines.find((l) => l.area === "decor")!;
    expect(decor.hostLineCents).toBe(30000);
    expect(decor.vendorOfferCents).toBe(26955);
    // hourly at config.package.default_hours (2 h)
    expect(r.lines.find((l) => l.area === "photography")!.hostLineCents).toBe(24000);
    expect(r.totalCents).toBe(r.lines.reduce((s, l) => s + l.hostLineCents, 0));
  });

  it("only bakers who do eggless, when the host asked for eggless, and the line says why", () => {
    const offers = [
      offer({ service: "cake", bakerPermit: "cfo_class_b", displayName: "Eggs Bakery" }, { baseCents: 9000 }),
      offer({ service: "cake", bakerPermit: "cfo_class_b", displayName: "Eggless Bakery", specialties: ["eggless"] }, { baseCents: 12000 }),
    ];
    const r = buildPackage(brief({ priorities: { cake: { wish: "must_have" } }, cake: { style: "theme", diet: ["eggless"] } }), offers, ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines[0].displayName).toBe("Eggless Bakery");
    expect(r.lines[0].why).toContain("Eggless, as you asked");
  });

  it.each([
    ["theme", "Two-tier theme cake", "A Jungle theme cake"],
    ["cupcakes", "Theme cupcakes, 24", "Cupcakes, as you asked"],
  ] as const)("a %s ask gets that kind of bake, even when another is cheaper", (style, name, why) => {
    const offers = [
      offer({ service: "cake", bakerPermit: "cfo_class_b" }, { name: "Theme cupcakes, 24", baseCents: 7200 }),
      offer({ service: "cake", bakerPermit: "cfo_class_b" }, { name: "Two-tier theme cake", baseCents: 18500 }),
    ];
    const r = buildPackage(brief({ priorities: { cake: { wish: "must_have" } }, cake: { style } }), offers, ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines[0].name).toBe(name);
    expect(r.lines[0].why).toContain(why);
    expect(r.options.cake![0].why).not.toContain(why);
  });

  it("a baker with no permit is never in the package", () => {
    const offers = [offer({ service: "cake", bakerPermit: "none" }, { baseCents: 9000 })];
    const r = buildPackage(brief({ priorities: { cake: { wish: "must_have" } }, cake: { style: "simple" } }), offers, ctx);
    expect(r.status === "ok" && r.lines).toEqual([]);
    expect(r.status === "ok" && r.leftOut[0]).toMatchObject({ area: "cake", reason: "no_pro" });
  });

  it("the activity follows the host's ranking, falling back to the next pick", () => {
    const ranked = [
      { name: "Slime making", id: "slime_making", source: "list" as const },
      { name: "Face painting", id: "face_painting", source: "list" as const },
    ];
    const pri = { activities: { wish: "must_have" as const } };
    const facePainter = offer({ service: "activity", specialties: ["face_painting"], displayName: "Face Fun" }, { baseCents: 25000 });
    const slime = offer({ service: "activity", specialties: ["slime"], displayName: "Slime Lab" }, { baseCents: 32000 });
    const both = buildPackage(brief({ priorities: pri, activities: { ranked } }), [facePainter, slime], ctx);
    if (both.status !== "ok") throw new Error(both.status);
    expect(both.lines[0].displayName).toBe("Slime Lab");
    expect(both.lines[0].why).toContain("Slime making, your first pick");
    const onlySecond = buildPackage(brief({ priorities: pri, activities: { ranked } }), [facePainter], ctx);
    if (onlySecond.status !== "ok") throw new Error(onlySecond.status);
    expect(onlySecond.lines[0].displayName).toBe("Face Fun");
    expect(onlySecond.lines[0].why).toContain("Face painting, your second pick");
  });

  it.each([
    ["serves a different city", { cities: ["Oakland"] }, {}],
    ["needs more notice than the party allows", { leadTimeDays: 90 }, {}],
    ["takes fewer kids than are coming", { maxKids: 10 }, {}],
    ["quotes above their public price", {}, { baseCents: 40000, publicPriceCents: 35000 }],
  ])("a pro who %s is not eligible", (_, over, pkg) => {
    const r = buildPackage(brief(), [offer({ service: "decor", ...over }, pkg)], ctx);
    expect(r.status === "ok" && r.lines).toEqual([]);
  });

  it("a pro with a distance instead of a city list is matched when the venue ZIP isn't known", () => {
    const r = buildPackage(brief({ zip: "95814" }), [offer({ service: "decor", cities: [], areaMiles: 30 }), offer({ service: "decor", cities: ["Fremont"] })], ctx);
    expect(r.status === "ok" && r.lines.map((l) => l.vendorId)).toEqual([expect.any(String)]);
    expect(r.status === "ok" && r.lines[0].pkgId).toBeDefined();
  });

  it("adds the pro's travel fee when the venue is outside their free cities", () => {
    const rule = { free_cities: ["Milpitas"], fee_outside_cents: 2000 };
    const r = buildPackage(brief(), [offer({ service: "decor", travelFeeRule: rule }, { baseCents: 30000 })], ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines[0].travelFeeCents).toBe(2000);
    expect(r.lines[0].hostLineCents).toBe(32000);
  });

  it("a firm budget is never exceeded: the lowest-rated extra is left out, with what adding it back costs", () => {
    const offers = [offer({ service: "decor" }, { baseCents: 60000 }), offer({ service: "photography" }, { baseCents: 30000 }), offer({ service: "rental" }, { baseCents: 20000 })];
    const r = buildPackage(
      brief({ budget_cents: 90000, budget_firm: true, priorities: { decor: { wish: "must_have" }, photography: { wish: "nice_to_have", rating: 4 }, rentals: { wish: "nice_to_have", rating: 2 } } }),
      offers,
      ctx,
    );
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.totalCents).toBeLessThanOrEqual(90000);
    expect(r.lines.map((l) => l.area).sort()).toEqual(["decor", "photography"]);
    expect(r.leftOut).toContainEqual({ area: "rentals", reason: "budget", addBackCents: 20000 });
  });

  it("a higher-rated area gets more of the budget left over", () => {
    const offers = [
      offer({ service: "decor" }, { baseCents: 20000 }),
      offer({ service: "decor" }, { baseCents: 50000 }),
      offer({ service: "photography" }, { baseCents: 15000 }),
      offer({ service: "photography" }, { baseCents: 40000 }),
    ];
    const r = buildPackage(
      brief({ budget_cents: 80000, priorities: { decor: { wish: "nice_to_have", rating: 5 }, photography: { wish: "nice_to_have", rating: 2 } } }),
      offers,
      ctx,
    );
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines.find((l) => l.area === "decor")!.hostLineCents).toBe(50000);
    expect(r.lines.find((l) => l.area === "photography")!.hostLineCents).toBe(15000);
  });

  it("return gifts the host buys, and a cake they bring, are left out with the reason", () => {
    const r = buildPackage(
      brief({ priorities: { decor: { wish: "must_have" }, return_gifts: { wish: "must_have" }, cake: { wish: "nice_to_have" } }, return_gifts: { style: "host_buys" }, cake: { style: "own" } }),
      [offer({ service: "decor" }), offer({ service: "return_gift" }, { priceRule: "per_head", rateCents: 800, baseCents: null }), offer({ service: "cake", bakerPermit: "cfo_class_b" })],
      ctx,
    );
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines.map((l) => l.area)).toEqual(["decor"]);
    expect(r.leftOut).toEqual(expect.arrayContaining([{ area: "return_gifts", reason: "host_buys" }, { area: "cake", reason: "host_brings" }]));
  });

  it("return gifts are priced per kid at the host's own per-gift amount, theme gifts for a theme ask", () => {
    const gifts = [
      offer({ service: "return_gift" }, { name: "Ready gift pack", priceRule: "per_head", rateCents: 600, baseCents: null }),
      offer({ service: "return_gift" }, { name: "Theme gift bag", priceRule: "per_head", rateCents: 900, baseCents: null }),
      offer({ service: "return_gift" }, { name: "Theme keepsake box", priceRule: "per_head", rateCents: 1800, baseCents: null }),
    ];
    const ask = (style: "theme" | "generic") =>
      buildPackage(brief({ kids: 15, budget_cents: 20000, priorities: { return_gifts: { wish: "must_have" } }, return_gifts: { style, per_gift_budget_cents: 1000 } }), gifts, ctx);
    const theme = ask("theme");
    if (theme.status !== "ok") throw new Error(theme.status);
    expect(theme.lines[0]).toMatchObject({ name: "Theme gift bag", hostLineCents: 13500 });
    expect(theme.lines[0].why).toContain("Jungle theme gifts, one for each kid");
    const generic = ask("generic");
    if (generic.status !== "ok") throw new Error(generic.status);
    expect(generic.lines[0].name).toBe("Ready gift pack");
    expect(generic.lines[0].why.join()).not.toMatch(/theme/);
  });

  it("offers other choices per line, and swapping one updates the total", () => {
    const offers = [offer({ service: "decor" }, { baseCents: 30000 }), offer({ service: "decor" }, { baseCents: 45000 }), offer({ service: "decor" }, { baseCents: 20000 })];
    const r = buildPackage(brief({ budget_cents: 30000, budget_firm: true }), offers, ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines[0].hostLineCents).toBe(30000);
    const choices = r.options.decor!;
    expect(choices.length).toBeLessThanOrEqual(config.package.other_options_per_line);
    expect(choices.map((c) => c.pkgId)).not.toContain(r.lines[0].pkgId);
    const pricier = choices.find((c) => c.hostLineCents === 45000)!;
    const after = swapOption(r, "decor", pricier.pkgId, config);
    expect(after.totalCents).toBe(45000);
    expect(after.lines[0].pkgId).toBe(pricier.pkgId);
    expect(after.options.decor!.map((c) => c.pkgId)).toContain(r.lines[0].pkgId);
    expect(after.overBudgetCents).toBe(15000);
  });

  it("carries the sample mark so the screen can label made-up pros", () => {
    const r = buildPackage(brief(), [offer({ service: "decor", sample: true })], ctx);
    expect(r.status === "ok" && r.lines[0].sample).toBe(true);
  });

  it("with nothing to include, says so rather than building an empty package", () => {
    expect(buildPackage(brief({ priorities: { decor: { wish: "dont_want" } } }), [], ctx).status).toBe("nothing_asked");
  });
});

describe("makeup and hair lines (decisions 2026-12-07)", () => {
  const glam = { glam: { wanted: true as const, services: ["makeup" as const], people: 3, for: ["mom" as const, "family" as const] } };
  const artist = (over: Partial<Offer> = {}, pkg: Partial<Offer["pkg"]> = {}) =>
    offer({ service: "makeup", city: "Fremont", cities: [], travelFeeRule: { fee_outside_cents: 2500 }, ...over }, { name: "Party makeup", priceRule: "per_head", baseCents: null, rateCents: 6000, ...pkg });

  it("adds a makeup line priced per person, with no travel fee, showing the pro's city (never an address)", () => {
    const r = buildPackage(brief(glam), [offer({ service: "decor" }), artist()], ctx);
    if (r.status !== "ok") throw new Error(r.status);
    const line = r.lines.find((l) => l.area === "makeup")!;
    expect(line).toMatchObject({ label: "Makeup", quoteCents: 18000, hostLineCents: 18000, vendorOfferCents: 16200, travelFeeCents: 0, where: "Fremont", priceWords: "$60 per person", mustHave: false });
    expect(line.why).toContain("For 3 people, as you asked");
    expect(r.lines.find((l) => l.area === "decor")!.where).toBeNull();
  });

  it("the family goes to them, so the pro doesn't have to serve the venue's city; a pro in the party's city is picked first", () => {
    const far = artist({ city: "San Jose" }, { rateCents: 5000 });
    const near = artist({ city: "Fremont" }, { rateCents: 7000 });
    const r = buildPackage(brief(glam), [far, near], ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines.find((l) => l.area === "makeup")!.where).toBe("Fremont");
    expect(r.options.makeup!.map((o) => o.where)).toEqual(["San Jose"]);
  });

  it("no line when they said no, or asked only for hair and there's no hair stylist yet", () => {
    const no = buildPackage(brief({ glam: { wanted: false } }), [offer({ service: "decor" }), artist()], ctx);
    if (no.status !== "ok") throw new Error(no.status);
    expect(no.lines.map((l) => l.area)).toEqual(["decor"]);
    const hair = buildPackage(brief({ glam: { ...glam.glam, services: ["hair"] } }), [offer({ service: "decor" }), artist()], ctx);
    if (hair.status !== "ok") throw new Error(hair.status);
    expect(hair.leftOut).toContainEqual({ area: "hair", reason: "no_pro" });
  });
});
