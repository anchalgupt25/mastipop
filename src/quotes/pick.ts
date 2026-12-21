// Flow 10 part 3: choosing between pros' quotes by what matters most to the family. Pure code; Mia may
// summarise the pick, never make it (hard rules 1 and 2).
import type { Closeness, QuoteAnswer, QuoteArea } from "./rules";

export type TopPriority = "price" | "quality" | "likeness" | "wow";
export type SizeKey = "backdrop_cents" | "full_cents" | "cake_cents";

/** One picture a pro said they can make, with their prices, as code compares it. */
export interface QuoteChoice {
  requestId: string;
  vendorId: string;
  area: QuoteArea;
  photoId: string;
  answer: Exclude<QuoteAnswer, "not_this">;
  changes: string | null;
  closeness: Closeness;
  /**
   * Per size: what the family would pay, and the pro's own quote plus any travel fee (code and founder
   * only). Principal model: the family's price is the agreed price, so many quotes share one.
   */
  sizes: { key: SizeKey; hostCents: number; quoteCents?: number }[];
  /** Founder level rank, higher is better (premium 4 … trial 1; unset ranks with standard). */
  levelRank: number;
  /** How many of the founder's style tags match this party. */
  style: number;
  lastOfferedAt: string | null;
}

const CLOSE_RANK: Record<Closeness, number> = { same: 3, close: 2, different: 1 };
/** The cheapest way to have this picture: what a firm budget and "best price" compare. */
export const fromCents = (c: QuoteChoice) => Math.min(...c.sizes.map((s) => s.hostCents));
/** The pro's lowest quote: what MastiPop pays out. */
const quoteFrom = (c: QuoteChoice) => Math.min(...c.sizes.map((s) => s.quoteCents ?? s.hostCents));

type Cmp = (x: QuoteChoice, y: QuoteChoice) => number;
const byPrice: Cmp = (x, y) => fromCents(x) - fromCents(y);
const byClose: Cmp = (x, y) => CLOSE_RANK[y.closeness] - CLOSE_RANK[x.closeness];
const byLevel: Cmp = (x, y) => y.levelRank - x.levelRank;
const byStyle: Cmp = (x, y) => y.style - x.style;
/** §1.4 rule 18: when the family's side is equal, the lower quote wins. */
const byQuote: Cmp = (x, y) => quoteFrom(x) - quoteFrom(y);

/** Flow 10 part 3, one row per priority. */
const ORDER: Record<TopPriority, Cmp[]> = {
  price: [byPrice],
  quality: [byLevel, byClose, byPrice],
  likeness: [byClose, byPrice],
  wow: [byLevel, byStyle, byClose, byPrice],
};

export const PICK_REASON: Record<TopPriority, string> = {
  price: "The best price that still looks close to their pictures",
  quality: "The highest-rated pro who quoted",
  likeness: "The closest to their pictures",
  wow: "The pro most likely to make it a wow moment",
};

export interface PickInput {
  first: TopPriority;
  second?: TopPriority;
  /** "Just like the picture": a different look is never picked. */
  fidelity?: "exact" | "close" | "open";
  /** With a firm budget, the most this area may cost; null when flexible or no number. */
  maxCents: number | null;
}

/**
 * The pick among answered quotes (flow 10 part 3): the first priority's order, then the second's, then
 * §1.4 rule 5 (style, level, rotation). A firm budget is never exceeded. Null when nothing qualifies.
 */
export function pickQuote(choices: QuoteChoice[], input: PickInput): { choice: QuoteChoice; reason: string } | null {
  let list = choices.filter((c) => c.sizes.length > 0);
  if (input.fidelity === "exact") list = list.filter((c) => c.closeness !== "different");
  if (input.maxCents !== null) list = list.filter((c) => fromCents(c) <= input.maxCents!);
  // Best price still has to look like their pictures: at least "close", when any quote is.
  if (input.first === "price" && list.some((c) => c.closeness !== "different")) list = list.filter((c) => c.closeness !== "different");
  if (!list.length) return null;
  // Picture first (founder, 2026-12-20): as it is › small changes, whatever the family's priority. Then
  // their own priorities, then the lower quote, before style, level and rotation.
  const order = [byClose, ...ORDER[input.first], ...(input.second && input.second !== input.first ? ORDER[input.second] : []), byQuote, byStyle, byLevel];
  const sorted = [...list].sort((x, y) => {
    for (const f of order) {
      const d = f(x, y);
      if (d) return d;
    }
    return (x.lastOfferedAt ?? "").localeCompare(y.lastOfferedAt ?? "") || x.requestId.localeCompare(y.requestId) || x.photoId.localeCompare(y.photoId);
  });
  return { choice: sorted[0], reason: PICK_REASON[input.first] };
}
