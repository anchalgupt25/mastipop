// Flow 10 part 2 (quotes first): which pros to ask, and checking a pro's quote. Pure functions; the
// server reads and writes, the screens only show. Code decides; Mia never sets or changes a price.
import type { Config } from "@/config";
import type { PricedOption } from "@/package/build";

export type QuoteArea = "decor" | "cake";
export type QuoteAnswer = "as_is" | "with_changes" | "not_this";
export type Closeness = "same" | "close" | "different";

/**
 * Up to `n` pros to ask, one row each, in §1.4 rule 5 order without the price target (the quote sets
 * the price): best fit with the family's asks, more style tags matched, higher founder level, then
 * rotation (never given a job first, then the longest ago). Pros already asked are skipped.
 */
export function prosToAsk(eligible: PricedOption[], n: number, alreadyAsked: ReadonlySet<string> = new Set()): PricedOption[] {
  const best = new Map<string, PricedOption>();
  for (const o of eligible) {
    if (alreadyAsked.has(o.vendorId)) continue;
    const cur = best.get(o.vendorId);
    if (!cur || o.fit > cur.fit) best.set(o.vendorId, o);
  }
  return [...best.values()]
    .sort(
      (x, y) =>
        y.fit - x.fit ||
        (y.style ?? 0) - (x.style ?? 0) ||
        (y.levelRank ?? 0) - (x.levelRank ?? 0) ||
        (x.lastOfferedAt ?? "").localeCompare(y.lastOfferedAt ?? "") ||
        x.vendorId.localeCompare(y.vendorId),
    )
    .slice(0, Math.max(0, n));
}

/** The family's design choice, in plain words for the pro. */
export const FIDELITY_FOR_PRO: Record<string, string> = {
  exact: "They'd like it just as it is in the picture.",
  close: "Small changes are OK if they look good in the design.",
  open: "Small changes are OK if they look good in the design.",
};

/** Flow 10 (principal model): closeness comes from the pro's answer; the pro isn't asked separately. */
export const CLOSENESS_OF: Record<"as_is" | "with_changes", Closeness> = { as_is: "same", with_changes: "close" };

/** The sizes a pro prices: decor in two sizes (flow 10), cake in one. */
export const SIZES: Record<QuoteArea, { key: "backdrop_cents" | "full_cents" | "cake_cents"; label: string }[]> = {
  decor: [
    { key: "backdrop_cents", label: "Backdrop and cake stand" },
    { key: "full_cents", label: "Backdrop, cake stand, welcome board and small arch" },
  ],
  cake: [{ key: "cake_cents", label: "The cake" }],
};

export interface QuoteItemInput {
  photo_id: string;
  answer: QuoteAnswer;
  changes?: string;
  closeness?: Closeness;
  backdrop_cents?: number;
  full_cents?: number;
  cake_cents?: number;
}

export interface CheckedItem {
  photoId: string;
  answer: QuoteAnswer;
  changes: string | null;
  closeness: Closeness | null;
  backdropCents: number | null;
  fullCents: number | null;
  cakeCents: number | null;
}

export type QuoteCheck = { ok: true; items: CheckedItem[]; needsFounderOk: boolean } | { ok: false; reason: string };

const ANSWERS = ["as_is", "with_changes", "not_this"];

/**
 * A pro's quote, checked: every picture answered once; "with changes" says what and how; anything they
 * can make has how close it will look and a price for at least one size (decor) or the cake. A price
 * above the pro's highest public price in that category (or with no public price) waits for the
 * founder's OK (hard rule 11).
 */
export function checkQuote(
  input: { items: QuoteItemInput[] },
  ctx: { area: QuoteArea; photoIds: string[]; maxPublicCents: number | null },
  cfg: Config,
): QuoteCheck {
  const items = Array.isArray(input?.items) ? input.items : [];
  const ids = items.map((i) => String(i?.photo_id ?? ""));
  if (items.length !== ctx.photoIds.length || new Set(ids).size !== ids.length || !ctx.photoIds.every((p) => ids.includes(p))) {
    return { ok: false, reason: "Please answer for every picture." };
  }
  const out: CheckedItem[] = [];
  let needsFounderOk = false;
  for (const raw of items) {
    const which = ctx.photoIds.length > 1 ? ` for picture ${ctx.photoIds.indexOf(String(raw.photo_id)) + 1}` : "";
    if (!ANSWERS.includes(raw.answer)) return { ok: false, reason: `Can you make it${which}?` };
    if (raw.answer === "not_this") {
      out.push({ photoId: String(raw.photo_id), answer: "not_this", changes: null, closeness: null, backdropCents: null, fullCents: null, cakeCents: null });
      continue;
    }
    const changes = typeof raw.changes === "string" ? raw.changes.trim().slice(0, 500) : "";
    if (raw.answer === "with_changes" && changes.length < 3) return { ok: false, reason: `What would you change, and how${which}?` };
    const price = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v));
    const prices = { backdropCents: price(raw.backdrop_cents), fullCents: price(raw.full_cents), cakeCents: price(raw.cake_cents) };
    for (const v of Object.values(prices)) {
      if (v !== null && (!Number.isInteger(v) || v <= 0 || v > cfg.quotes.max_price_cents)) return { ok: false, reason: `Please check the price${which}.` };
    }
    if (ctx.area === "decor") {
      prices.cakeCents = null;
      if (prices.backdropCents === null && prices.fullCents === null) return { ok: false, reason: `Please add a price for at least one size${which}.` };
    } else {
      prices.backdropCents = null;
      prices.fullCents = null;
      if (prices.cakeCents === null) return { ok: false, reason: `Please add your price${which}.` };
    }
    for (const v of Object.values(prices)) if (v !== null && (ctx.maxPublicCents === null || v > ctx.maxPublicCents)) needsFounderOk = true;
    out.push({ photoId: String(raw.photo_id), answer: raw.answer, changes: raw.answer === "with_changes" ? changes : null, closeness: CLOSENESS_OF[raw.answer], ...prices });
  }
  return { ok: true, items: out, needsFounderOk };
}
