// Flow 10 part 2 (quotes first): which pros to ask, and checking a pro's quote. Pure functions; the
// server reads and writes, the screens only show. Code decides; Mia never sets or changes a price.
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
}

export interface CheckedItem {
  photoId: string;
  answer: QuoteAnswer;
  changes: string | null;
  closeness: Closeness | null;
  backdropCents: number | null;
  fullCents: number | null;
  cakeCents: number | null;
  /** Fixed-price ask: Mia's sort of the changes (unsure = large), and the changes in plain words for the family. */
  changeSize?: "small" | "large" | null;
  familyWords?: string | null;
}

export type AnswersCheck = { ok: true; items: { photoId: string; answer: QuoteAnswer; changes: string | null }[] } | { ok: false; reason: string };

const ANSWERS = ["as_is", "with_changes", "not_this"];
const PRICE_KEYS = ["backdrop_cents", "full_cents", "cake_cents", "price", "cents"];

/**
 * The pro's answers, checked (fixed-price ask, decisions 2026-12-20): every picture answered once, and
 * "similar, with changes" says what. The price comes from the pro's own list, so an answer carrying a
 * price is rejected.
 */
export function checkAnswers(input: { items: QuoteItemInput[] }, ctx: { photoIds: string[] }): AnswersCheck {
  const items = Array.isArray(input?.items) ? input.items : [];
  if (items.some((i) => i && typeof i === "object" && PRICE_KEYS.some((k) => k in i))) return { ok: false, reason: "The price comes from your own list, so there's no price to add." };
  const ids = items.map((i) => String(i?.photo_id ?? ""));
  if (items.length !== ctx.photoIds.length || new Set(ids).size !== ids.length || !ctx.photoIds.every((p) => ids.includes(p))) {
    return { ok: false, reason: "Please answer for every picture." };
  }
  const out: { photoId: string; answer: QuoteAnswer; changes: string | null }[] = [];
  for (const raw of items) {
    const which = ctx.photoIds.length > 1 ? ` for picture ${ctx.photoIds.indexOf(String(raw.photo_id)) + 1}` : "";
    if (!ANSWERS.includes(raw.answer)) return { ok: false, reason: `Can you recreate it${which}?` };
    const changes = typeof raw.changes === "string" ? raw.changes.trim().slice(0, 500) : "";
    if (raw.answer === "with_changes" && changes.length < 3) return { ok: false, reason: `What would you change${which}?` };
    out.push({ photoId: String(raw.photo_id), answer: raw.answer, changes: raw.answer === "with_changes" ? changes : null });
  }
  return { ok: true, items: out };
}

/** How close it will look, from the answer and Mia's sort of the changes. Large changes are never picked. */
export function closenessFor(answer: QuoteAnswer, changeSize: "small" | "large" | null | undefined): Closeness | null {
  if (answer === "as_is") return "same";
  if (answer === "with_changes") return changeSize === "small" ? "close" : "different";
  return null;
}

/** A price above the pro's highest public price in that category (or none on file) waits for the founder's OK (hard rule 11). */
export const needsFounderOk = (prices: (number | null)[], maxPublicCents: number | null) => prices.some((v) => v !== null && (maxPublicCents === null || v > maxPublicCents));
