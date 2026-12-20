// Flow 10 step 6h (principal model, business-rules §1.4 rule 16): Mia's rough estimate for a design, on
// the high side, before any pro is asked. Pure: eligible priced options in, numbers out. The family
// never hears a pro's name or a pro's own price, only this estimate.
import type { PricedOption } from "@/package/build";

export interface DesignEstimate {
  /** The high-side estimate: the highest eligible pro's typical price, rounded up. */
  estimateCents: number;
  /** The middle of the eligible pros' typical prices, rounded up: offered when it feels high. */
  middleCents: number;
  /** Each pro's typical price (founder and code only; never shown to the family). */
  typicalByVendor: Map<string, number>;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const roundUp = (c: number, step: number) => Math.ceil(c / step) * step;

/** A pro's typical price in a category: the middle of their eligible options' quotes for this party. */
export function typicalPrices(options: PricedOption[]): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const o of options) by.set(o.vendorId, [...(by.get(o.vendorId) ?? []), o.quoteCents]);
  return new Map([...by].map(([v, xs]) => [v, median(xs)]));
}

export function designEstimate(options: PricedOption[], roundCents: number): DesignEstimate | null {
  const typicalByVendor = typicalPrices(options);
  if (!typicalByVendor.size) return null;
  const all = [...typicalByVendor.values()];
  return { estimateCents: roundUp(Math.max(...all), roundCents), middleCents: roundUp(median(all), roundCents), typicalByVendor };
}

/** The pros worth asking: their typical price is within what the family agreed to. */
export const withinAgreed = (typical: Map<string, number>, agreedCents: number | null | undefined) => (vendorId: string) =>
  agreedCents == null || (typical.get(vendorId) ?? Infinity) <= agreedCents;
