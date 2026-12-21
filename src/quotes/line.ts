// Flow 10 part 3: a pro's answered quote as a package line, through the same priceLine as every line.
// Principal model (§1.4 rule 17): with pricing.margin_enabled, the family's price is the price they
// agreed to at step 6h, never below the pro's quote (plus any travel fee); otherwise the quote.
import { cityForZip } from "@/geo/zip-city";
import type { Brief } from "@/intake/fields";
import { priceLine } from "@/money";
import { price, type BuildContext, type LineSize, type Offer, type PricedOption } from "@/package/build";
import type { Closeness, QuoteArea } from "./rules";
import { SIZES } from "./rules";
import type { SizeKey } from "./pick";

export interface AnsweredItem {
  requestId: string;
  vendorId: string;
  area: QuoteArea;
  photoId: string;
  answer: "as_is" | "with_changes";
  changes: string | null;
  /** Mia's plain-words version of the changes: the only words the family sees (fixed-price ask). */
  familyWords?: string | null;
  closeness: Closeness;
  prices: Partial<Record<SizeKey, number>>;
}

export const CLOSENESS_FOR_HOST: Record<Closeness, string> = {
  same: "Our pro says it will look almost the same as your picture",
  close: "Our pro says it will look close to your picture, with a few changes",
  different: "Our pro will make their own take on your picture",
};

/** The pro's row this line is filed under: the package with the public price nearest the quote. */
export function nearestOffer(offers: Offer[], vendorId: string, service: string, cents: number): Offer | null {
  const mine = offers.filter((o) => o.vendorId === vendorId && o.service === service);
  if (!mine.length) return null;
  const dist = (o: Offer) => Math.abs((o.pkg.publicPriceCents ?? o.pkg.baseCents ?? 0) - cents);
  return [...mine].sort((x, y) => dist(x) - dist(y) || x.pkg.id.localeCompare(y.pkg.id))[0];
}

/** The line, or null when the pro can't be put in this package (quote guard, baker permit). */
export function quoteLine(q: AnsweredItem, offer: Offer, b: Brief, ctx: BuildContext): PricedOption | null {
  const mustHave = b.priorities?.[q.area]?.wish === "must_have";
  const base = price(offer, q.area, b, ctx, cityForZip(b.zip), [], mustHave, 0, true);
  if (!base) return null;
  const fee = base.travelFeeCents;
  const agreed = agreedFor(b, q.area);
  const sizes: LineSize[] = [];
  for (const s of SIZES[q.area]) {
    const cents = q.prices[s.key];
    if (!cents) continue;
    const priced = priceLine({ quoteCents: cents + fee, agreedCents: agreedShare(agreed, q, s.key), category: q.area, bakerPermit: offer.bakerPermit ?? undefined, founding: offer.foundingUntil !== null && ctx.today < offer.foundingUntil }, ctx.config);
    if (!priced.eligible) return null;
    sizes.push({ key: s.key as LineSize["key"], label: s.label, quoteCents: cents + fee, hostLineCents: priced.hostLineCents, vendorOfferCents: priced.vendorOfferCents, ourPick: s.key === "full_cents" });
  }
  if (!sizes.length) return null;
  // Two decor sizes: the full set comes picked (founder, 2026-12-15); the family can keep it simpler.
  const first = sizes.find((s) => s.key === "full_cents") ?? sizes[0];
  const two = q.area === "decor" && sizes.length > 1;
  const why = [CLOSENESS_FOR_HOST[q.closeness]];
  if (mustHave) why.push(`You said ${q.area} is a must`);
  return {
    ...base,
    name: q.area === "decor" ? (two ? "Decor made from your picture" : sizes[0].label) : "Cake made from your picture",
    includes: q.answer === "with_changes" ? (q.familyWords ?? "Our pro will make a few small changes to your picture.") : "Made as in your picture.",
    priceWords: "Priced for your picture",
    quoteCents: first.quoteCents,
    hostLineCents: first.hostLineCents,
    vendorOfferCents: first.vendorOfferCents,
    why,
    quote: { requestId: q.requestId, photoId: q.photoId, answer: q.answer, closeness: q.closeness, changes: q.changes },
    ...(q.area === "decor" ? { sizes, size: first.key } : {}),
  };
}

/** The price the family agreed to for this area at step 6h, if any. */
export function agreedFor(b: Brief, area: QuoteArea): number | undefined {
  const e = b[`estimate_${area}`];
  return e && e.answer !== "none" ? e.agreed_cents : undefined;
}

/**
 * The agreed price for one size. The estimate is for the full decor (backdrop, welcome board and a small
 * arch), so the full size gets it and the backdrop-only size the same share as the pro's two quotes
 * (§1.4 rule 17). Only one size quoted, or cake: the agreed price as it is.
 */
export function agreedShare(agreed: number | undefined, q: Pick<AnsweredItem, "prices">, key: string): number | undefined {
  if (!agreed) return undefined;
  const full = q.prices.full_cents;
  const back = q.prices.backdrop_cents;
  if (key === "backdrop_cents" && full && back) return Math.round((agreed * back) / full);
  return agreed;
}
