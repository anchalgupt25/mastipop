// Principal model (business-rules §1.0, §1.4 rules 16–18; flow 10 steps 6h and part 3). Table-driven
// from the rules' own worked example: quotes $500 and $550, the family agreed to $600 (10% commission).
import { describe, expect, it } from "vitest";
import { config, withOverrides } from "@/config";
import type { Brief } from "@/intake/fields";
import { priceLine } from "@/money";
import type { BuildContext, Offer, PricedOption } from "@/package/build";
import { designEstimate, typicalPrices, withinAgreed } from "@/quotes/estimate";
import { agreedShare, quoteLine, type AnsweredItem } from "@/quotes/line";
import { pickQuote, type QuoteChoice } from "@/quotes/pick";

const on = withOverrides({ pricing: { margin_enabled: true } });
const $ = (d: number) => d * 100;

describe("§1.4 rule 17: the family's price under the principal model", () => {
  it.each([
    // [quote, agreed, margin on?, family pays, pro is offered]
    ["agreed above the quote: the agreed price", $(500), $(600), true, $(600), $(450)],
    ["agreed below the quote: never below the quote", $(550), $(500), true, $(550), $(495)],
    ["no agreed price: the quote", $(500), undefined, true, $(500), $(450)],
    ["margin off (live until R20): the quote", $(500), $(600), false, $(500), $(450)],
    ["rounded up to the dollar", 50001, $(600), true, $(600), 45001],
  ] as const)("%s", (_, quoteCents, agreedCents, marginOn, family, offer) => {
    const r = priceLine({ quoteCents, agreedCents, category: "decor" }, marginOn ? on : config);
    expect(r).toEqual({ eligible: true, hostLineCents: family, vendorOfferCents: offer });
  });

  it("a Class A baker paid directly keeps their own price, no margin (R21)", () => {
    const r = priceLine({ quoteCents: $(150), agreedCents: $(200), category: "cake", bakerPermit: "cfo_class_a" }, on);
    expect(r).toMatchObject({ eligible: true, hostLineCents: $(150), paidDirect: true });
  });

  it("a quote above the pro's public price is still blocked", () => {
    expect(priceLine({ quoteCents: $(700), publicPriceCents: $(600), agreedCents: $(800) }, on)).toEqual({ eligible: false, flag: "quote_above_public" });
  });

  it("the backdrop-only size gets the same share of the agreed price as the pro's two quotes", () => {
    const q = { prices: { backdrop_cents: $(300), full_cents: $(600) } };
    expect(agreedShare($(700), q, "full_cents")).toBe($(700));
    expect(agreedShare($(700), q, "backdrop_cents")).toBe($(350));
    expect(agreedShare($(700), { prices: { backdrop_cents: $(300) } }, "backdrop_cents")).toBe($(700));
    expect(agreedShare(undefined, q, "full_cents")).toBeUndefined();
  });
});

describe("§1.4 rule 16: the rough estimate, on the high side", () => {
  const opt = (vendorId: string, quoteCents: number) => ({ vendorId, quoteCents }) as PricedOption;
  it("is the highest pro's typical price rounded up to $25; the middle is offered when it feels high", () => {
    const e = designEstimate([opt("a", $(400)), opt("a", $(500)), opt("b", 55010), opt("c", $(300))], config.pricing.estimate_round_cents)!;
    expect(e.estimateCents).toBe($(575)); // b: $550.10 → $575
    expect(e.middleCents).toBe($(450)); // a's typical $450
    expect(designEstimate([], 2500)).toBeNull();
  });
  it("pros above the agreed price aren't asked", () => {
    const t = typicalPrices([opt("a", $(500)), opt("b", $(550)), opt("c", $(900))]);
    const fits = withinAgreed(t, $(600));
    expect(["a", "b", "c"].filter(fits)).toEqual(["a", "b"]);
    expect(["a", "b", "c"].filter(withinAgreed(t, undefined))).toEqual(["a", "b", "c"]);
  });
});

describe("§1.4 rule 18: the same job at the same family price, the lower quote wins", () => {
  const choice = (id: string, quote: number, over: Partial<QuoteChoice> = {}): QuoteChoice => ({
    requestId: id, vendorId: id, area: "decor", photoId: "p", answer: "as_is", changes: null, closeness: "same",
    sizes: [{ key: "full_cents", hostCents: $(600), quoteCents: quote }], levelRank: 3, style: 0, lastOfferedAt: null, ...over,
  });
  it.each(["price", "quality", "likeness", "wow"] as const)("priority %s: A ($500) over B ($550)", (first) => {
    const pick = pickQuote([choice("B", $(550)), choice("A", $(500))], { first, maxCents: null });
    expect(pick?.choice.requestId).toBe("A");
  });
  it("a closer look still wins for a family who cares most about likeness", () => {
    const pick = pickQuote([choice("A", $(500), { closeness: "close" }), choice("B", $(550))], { first: "likeness", maxCents: null });
    expect(pick?.choice.requestId).toBe("B");
  });
});

describe("a quoted line at the agreed price", () => {
  const ctx: BuildContext = { today: "2027-01-01", config: on };
  const pro = {
    vendorId: "v1", displayName: "Secret Pro Name", sample: false, bakerPermit: null, city: "Fremont", cities: ["Fremont"], areaMiles: null, travelFeeRule: null, specialties: [], maxKids: null, leadTimeDays: null, foundingUntil: null, service: "decor",
    pkg: { id: "p1", name: "Backdrop", includes: null, priceRule: "flat", baseCents: $(500), capKids: null, extraPerKidCents: null, rateCents: null, minHours: null, publicPriceCents: $(700), leadTimeDays: null },
  } as Offer;
  const item: AnsweredItem = { requestId: "r", vendorId: "v1", area: "decor", photoId: "ph", answer: "as_is", changes: null, closeness: "same", prices: { backdrop_cents: $(250), full_cents: $(500) } };
  const brief: Brief = { zip: "94538", occasion: "birthday", date: "2027-02-20", kids: 15, adults: 20, priorities: { decor: { wish: "must_have" } }, estimate_decor: { answer: "ok", estimate_cents: $(600), middle_cents: $(500), agreed_cents: $(600) } };
  it("the family pays the agreed price per size; the pro is offered their quote minus 10%", () => {
    const line = quoteLine(item, pro, brief, ctx)!;
    expect(line.sizes).toEqual([
      expect.objectContaining({ key: "backdrop_cents", quoteCents: $(250), hostLineCents: $(300), vendorOfferCents: $(225) }),
      expect.objectContaining({ key: "full_cents", quoteCents: $(500), hostLineCents: $(600), vendorOfferCents: $(450) }),
    ]);
    expect(JSON.stringify([line.why, line.includes, line.priceWords, line.name])).not.toMatch(/Secret|quote/i);
  });
});
