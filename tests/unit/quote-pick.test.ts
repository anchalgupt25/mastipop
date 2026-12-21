// Flow 10 part 3: picking among pros' quotes by what matters most (one row per priority), decor in two
// sizes with the full set picked (founder 2026-12-15), and photography as an add-on that starts switched off.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import type { Brief } from "@/intake/fields";
import { buildPackage, chooseSize, needsSize, PHOTO_ADDON_LINE, setAddOn, type BuildContext, type Offer } from "@/package/build";
import { nearestOffer, quoteLine, type AnsweredItem } from "@/quotes/line";
import { pickQuote, type QuoteChoice } from "@/quotes/pick";

let n = 0;
function choice(over: Partial<QuoteChoice> & { cents?: number }): QuoteChoice {
  n += 1;
  const { cents = 50000, ...rest } = over;
  return { requestId: `r${n}`, vendorId: `v${n}`, area: "decor", photoId: "ph1", answer: "as_is", changes: null, closeness: "close", sizes: [{ key: "full_cents", hostCents: cents }], levelRank: 3, style: 0, lastOfferedAt: null, ...rest };
}

describe("picking a quote by what matters most (flow 10 part 3)", () => {
  const cheapDifferent = choice({ requestId: "cheap-diff", cents: 20000, closeness: "different", levelRank: 1 });
  const cheapClose = choice({ requestId: "cheap-close", cents: 30000, closeness: "close", levelRank: 2 });
  const sameMid = choice({ requestId: "same-mid", cents: 45000, closeness: "same", levelRank: 3 });
  const premium = choice({ requestId: "premium", cents: 70000, closeness: "close", levelRank: 4, style: 0 });
  const premiumStyled = choice({ requestId: "premium-styled", cents: 80000, closeness: "close", levelRank: 4, style: 2 });
  const all = [cheapDifferent, cheapClose, sameMid, premium, premiumStyled];
  const allClose = [cheapDifferent, cheapClose, premium, premiumStyled];

  it.each([
    ["price", "cheap-close", "The best price that still looks close to their pictures"],
    ["quality", "premium", "The highest-rated pro who quoted"],
    ["likeness", "cheap-close", "The closest to their pictures"],
    ["wow", "premium-styled", "The pro most likely to make it a wow moment"],
  ] as const)("among equally close answers, %s → %s", (first, id, reason) => {
    expect(pickQuote(allClose, { first, maxCents: null })).toMatchObject({ choice: { requestId: id }, reason });
  });

  it.each(["price", "quality", "likeness", "wow"] as const)("picture first (founder, 2026-12-20): as it is beats cheaper or higher-rated small changes, for %s", (first) => {
    expect(pickQuote(all, { first, maxCents: null })?.choice.requestId).toBe("same-mid");
  });

  it("best price takes a different look only when nothing closer was quoted", () => {
    expect(pickQuote([cheapDifferent], { first: "price", maxCents: null })?.choice.requestId).toBe("cheap-diff");
  });

  it("'just like the picture' never picks a different look", () => {
    expect(pickQuote([cheapDifferent], { first: "price", fidelity: "exact", maxCents: null })).toBeNull();
    expect(pickQuote(allClose, { first: "price", fidelity: "exact", maxCents: null })?.choice.requestId).toBe("cheap-close");
  });

  it("a firm budget is never exceeded", () => {
    expect(pickQuote(all, { first: "quality", maxCents: 50000 })?.choice.requestId).toBe("same-mid");
    expect(pickQuote(all, { first: "quality", maxCents: 10000 })).toBeNull();
  });

  it("a decor quote fits a firm budget if its smaller size does", () => {
    const two = choice({ requestId: "two", sizes: [{ key: "backdrop_cents", hostCents: 30000 }, { key: "full_cents", hostCents: 60000 }] });
    expect(pickQuote([two], { first: "price", maxCents: 35000 })?.choice.requestId).toBe("two");
  });

  it("the second priority breaks ties, then style, level and rotation", () => {
    const a = choice({ requestId: "a", closeness: "same", cents: 50000, levelRank: 2 });
    const b = choice({ requestId: "b", closeness: "same", cents: 50000, levelRank: 4 });
    expect(pickQuote([a, b], { first: "likeness", maxCents: null })?.choice.requestId).toBe("b"); // level (rule 5)
    const c = choice({ requestId: "c", closeness: "same", cents: 40000, levelRank: 1 });
    const d = choice({ requestId: "d", closeness: "same", cents: 60000, levelRank: 4 });
    expect(pickQuote([c, d], { first: "likeness", maxCents: null })?.choice.requestId).toBe("c");
    const e = choice({ requestId: "e", closeness: "close", cents: 40000, levelRank: 4 });
    const f = choice({ requestId: "f", closeness: "close", cents: 40000, levelRank: 4, lastOfferedAt: "2026-01-01" });
    expect(pickQuote([f, e], { first: "price", second: "quality", maxCents: null })?.choice.requestId).toBe("e"); // never given a job first
  });
});

const ctx: BuildContext = { today: "2027-01-01", config };
function offer(over: Partial<Offer> & Pick<Offer, "service">, pkg: Partial<Offer["pkg"]> = {}): Offer {
  n += 1;
  return {
    vendorId: `v${n}`,
    displayName: `Pro ${n}`,
    sample: false,
    bakerPermit: null,
    city: "Fremont",
    cities: ["Fremont"],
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
const brief = (over: Partial<Brief> = {}): Brief => ({ zip: "94538", occasion: "birthday", date: "2027-02-20", kids: 15, adults: 20, priorities: { decor: { wish: "must_have" } }, ...over });

describe("a decor quote in the package: two sizes, the full set picked", () => {
  const pro = offer({ service: "decor", travelFeeRule: { free_cities: [], fee_outside_cents: 2500 } }, { publicPriceCents: 60000 });
  const item: AnsweredItem = { requestId: "r", vendorId: pro.vendorId, area: "decor", photoId: "ph", answer: "with_changes", changes: "pastel ballons pls", familyWords: "Our pro will use pastel balloons instead of gold.", closeness: "close", prices: { backdrop_cents: 30000, full_cents: 55000 } };

  it("prices each size at the pro's quote plus travel and picks the full set; the family can keep it simpler", () => {
    const line = quoteLine(item, pro, brief(), ctx)!;
    expect(line.sizes).toEqual([
      expect.objectContaining({ key: "backdrop_cents", hostLineCents: 32500, ourPick: false }),
      expect.objectContaining({ key: "full_cents", hostLineCents: 57500, ourPick: true }),
    ]);
    expect(line).toMatchObject({ size: "full_cents", hostLineCents: 57500, includes: "Our pro will use pastel balloons instead of gold.", quote: { requestId: "r", closeness: "close" } });
    // The family sees Mia's plain words, never the pro's own.
    expect(line?.includes).not.toContain("ballons pls");
    expect(needsSize(line)).toBe(false);

    const pkg = buildPackage(brief(), [], ctx);
    expect(pkg.status).toBe("ok");
    if (pkg.status !== "ok") return;
    const withLine = { ...pkg, lines: [line], totalCents: line.hostLineCents };
    const picked = chooseSize(withLine, "decor", "backdrop_cents", config);
    expect(picked.lines[0]).toMatchObject({ size: "backdrop_cents", hostLineCents: 32500, vendorOfferCents: expect.any(Number) });
    expect(picked.totalCents).toBe(32500);
    expect(needsSize(picked.lines[0])).toBe(false);
  });

  it("a pro who prices one size gets a single line, already sized", () => {
    const line = quoteLine({ ...item, prices: { full_cents: 50000 } }, pro, brief(), ctx)!;
    expect(line).toMatchObject({ name: "Backdrop, cake stand, welcome board and small arch", size: "full_cents", hostLineCents: 52500 });
    expect(needsSize(line)).toBe(false);
  });

  it("files the line under the pro's package with the nearest public price", () => {
    const a = offer({ service: "decor", vendorId: "same" }, { id: "small", publicPriceCents: 25000 });
    const b = offer({ service: "decor", vendorId: "same" }, { id: "big", publicPriceCents: 60000 });
    expect(nearestOffer([a, b], "same", "decor", 55000)?.pkg.id).toBe("big");
    expect(nearestOffer([a, b], "other", "decor", 55000)).toBeNull();
  });
});

describe("photography as an add-on (flow 10 part 4)", () => {
  const decor = offer({ service: "decor" });
  const photo = offer({ service: "photography" }, { baseCents: 40000 });
  const photoDear = offer({ service: "photography" }, { baseCents: 60000 });

  it.each([
    [undefined, true],
    ["dont_care", true],
    ["dont_want", false],
    ["sorted", false],
  ] as const)("photography wish %s → add-on offered: %s", (wish, offered) => {
    const r = buildPackage(brief({ priorities: { decor: { wish: "must_have" }, ...(wish ? { photography: { wish } } : {}) } }), [decor, photo, photoDear], ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines.map((l) => l.area)).toEqual(["decor"]);
    if (offered) expect(r.addOns).toEqual([expect.objectContaining({ area: "photography", addOn: true, hostLineCents: 40000, why: [PHOTO_ADDON_LINE] })]);
    else expect(r.addOns).toBeUndefined();
  });

  it("asked for photography: it's a line, not an add-on", () => {
    const r = buildPackage(brief({ priorities: { decor: { wish: "must_have" }, photography: { wish: "nice_to_have" } } }), [decor, photo], ctx);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.lines.map((l) => l.area)).toEqual(["decor", "photography"]);
    expect(r.addOns).toBeUndefined();
  });

  it("switched on it joins the package and the total; off again it leaves", () => {
    const r = buildPackage(brief(), [decor, photo], ctx);
    if (r.status !== "ok") throw new Error(r.status);
    const on = setAddOn(r, "photography", true, config);
    expect(on.lines.map((l) => l.area)).toEqual(["decor", "photography"]);
    expect(on.totalCents).toBe(r.totalCents + 40000);
    const off = setAddOn(on, "photography", false, config);
    expect(off.lines.map((l) => l.area)).toEqual(["decor"]);
    expect(off.totalCents).toBe(r.totalCents);
    expect(off.addOns).toHaveLength(1);
  });
});
