// All money is integer cents. Internal maths rounds half-up to the cent;
// host-facing line prices round up to the whole dollar (business-rules.md).
import type { Config } from "@/config";
import { localDateTime, shiftDate } from "@/time";

/** Half-up rounding to a whole cent, safe for values like 0.5 and 26955.000000001. */
export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5 + 1e-9);
}

export function pctOf(amountCents: number, pct: number): number {
  return roundHalfUp((amountCents * pct) / 100);
}

export function ceilToDollar(cents: number): number {
  return Math.ceil(cents / 100) * 100;
}

// ---------- §1.0–1.1 the principal model: commission and the family's price ----------

export type BakerPermit = "cfo_class_a" | "cfo_class_b" | "retail_permit" | "none";

export interface QuoteInput {
  quoteCents: number;
  publicPriceCents?: number;
  category?: string;
  bakerPermit?: BakerPermit;
  /** A founding pro inside their founding period: founding_pros.commission_pct instead of vendor_pct. */
  founding?: boolean;
  /**
   * The price the family agreed to for this line (flow 10 step 6h). With pricing.margin_enabled the
   * family's price is this, never below the pro's quote (§1.4 rule 17). The pro's offer never changes.
   */
  agreedCents?: number;
}

export type PricedLine =
  | { eligible: true; hostLineCents: number; vendorOfferCents: number; paidDirect?: true }
  | { eligible: false; flag: "quote_above_public" | "baker_permit_missing" };

export function priceLine(input: QuoteInput, cfg: Config): PricedLine {
  const { quoteCents, publicPriceCents, category, bakerPermit } = input;
  if (cfg.commission.block_quote_above_public_price && publicPriceCents !== undefined && quoteCents > publicPriceCents) {
    return { eligible: false, flag: "quote_above_public" };
  }
  // Principal model: MastiPop sets the family's price. With margin on and an agreed price, the line is
  // the agreed price (never below the quote); otherwise the pro's quote. Rounded up to the dollar.
  const agreed = cfg.pricing.margin_enabled && input.agreedCents ? input.agreedCents : 0;
  const hostLineCents = ceilToDollar(Math.max(quoteCents, agreed));

  if (category === "cake") {
    const permit = bakerPermit ?? "none";
    if (cfg.cake.direct_payment_permits.includes(permit)) {
      // Paid by the family straight to the baker: their own price, no margin (open question R21).
      const vendorOfferCents = quoteCents - pctOf(quoteCents, cfg.commission.class_a_cake_pct);
      return { eligible: true, hostLineCents: ceilToDollar(quoteCents), vendorOfferCents, paidDirect: true };
    }
    if (!cfg.cake.through_mastipop_permits.includes(permit)) {
      return { eligible: false, flag: "baker_permit_missing" };
    }
  }
  const pct = input.founding ? cfg.founding_pros.commission_pct : cfg.commission.vendor_pct;
  const vendorOfferCents = quoteCents - pctOf(quoteCents, pct);
  return { eligible: true, hostLineCents, vendorOfferCents };
}

type Line = { hostLineCents: number; vendorOfferCents: number };

export function hostTotal(lines: Line[]): number {
  return lines.reduce((sum, l) => sum + l.hostLineCents, 0);
}

// ---------- §3 vendor payouts ----------

/**
 * The pro's two Zelle payments for one job (business-rules.md §3): first_pct_of_price of their price
 * within 24 h of booking, and the rest of what they receive on party day. The final payment is the
 * remainder, so first + final always equals vendorOfferCents to the cent.
 */
export function vendorPayouts(
  input: { quoteCents: number; vendorOfferCents: number },
  cfg: Config,
): { firstCents: number; finalCents: number } {
  const firstCents = Math.min(pctOf(input.quoteCents, cfg.vendor_payouts.first_pct_of_price), input.vendorOfferCents);
  return { firstCents, finalCents: input.vendorOfferCents - firstCents };
}

// ---------- §1.2 planning fee ----------

export function planningFee(totalCents: number, cfg: Config): number {
  if (!cfg.planning_fee.enabled) return 0;
  const band = cfg.planning_fee.bands.find(
    (b) => totalCents >= b.min_total_cents && (b.max_total_cents === null || totalCents <= b.max_total_cents),
  );
  if (!band) throw new Error(`no planning-fee band for ${totalCents} cents`);
  return band.fee_cents;
}

/** What MastiPop keeps: host line prices + fee − what vendors are offered. */
export function mastipopEarnings(lines: Line[], cfg: Config): number {
  const total = hostTotal(lines);
  return total + planningFee(total, cfg) - lines.reduce((s, l) => s + l.vendorOfferCents, 0);
}

// ---------- §1.3 price rules ----------

export type PriceRule =
  | { rule: "flat"; baseCents: number }
  | { rule: "tiered"; baseCents: number; capKids: number; extraPerKidCents: number }
  | { rule: "per_head"; rateCents: number }
  | { rule: "hourly"; rateCents: number; minHours: number };

export function packagePrice(p: PriceRule, ask: { kids?: number; hours?: number }): number {
  switch (p.rule) {
    case "flat":
      return p.baseCents;
    case "tiered":
      return p.baseCents + Math.max(0, (ask.kids ?? 0) - p.capKids) * p.extraPerKidCents;
    case "per_head":
      return (ask.kids ?? 0) * p.rateCents;
    case "hourly":
      return roundHalfUp(p.rateCents * Math.max(ask.hours ?? 0, p.minHours));
  }
}

// ---------- §1.4 budget shares ----------

/** Split an amount by rating weights; shares always add up exactly (largest remainder). */
export function splitByRatings(amountCents: number, ratings: number[], cfg: Config): number[] {
  const weights = ratings.map((r) => {
    const w = cfg.category_weights_by_rating[String(r) as "1"];
    if (w === undefined) throw new Error(`rating must be 1–5, got ${r}`);
    return w;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return ratings.map(() => 0);
  const exact = weights.map((w) => (amountCents * w) / sum);
  const shares = exact.map(Math.floor);
  let left = amountCents - shares.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }
  return shares;
}

// ---------- §2 host payments and cancellations ----------

export interface Instalment {
  kind: "deposit" | "pre_party" | "party_day";
  amountCents: number;
  dueAt: Date;
}

export function paymentSchedule(totalCents: number, when: { partyDate: string; bookedAt: Date }, cfg: Config): Instalment[] {
  const [dep, pre, day] = cfg.host_payments.schedule;
  const deposit = pctOf(totalCents, dep.pct);
  const preParty = pctOf(totalCents, pre.pct);
  return [
    { kind: "deposit", amountCents: deposit, dueAt: when.bookedAt },
    {
      kind: "pre_party",
      amountCents: preParty,
      dueAt: localDateTime(shiftDate(when.partyDate, -pre.due_days_before), "00:00", cfg.timezone),
    },
    {
      kind: "party_day",
      amountCents: totalCents - deposit - preParty,
      dueAt: localDateTime(when.partyDate, day.due_local_time_default, cfg.timezone),
    },
  ];
}

export interface CancellationInput {
  totalCents: number;
  paidCents: number;
  partyDate: string;
  bookedAt: Date;
  cancelledAt: Date;
}

/**
 * What the host gets back or still owes when they cancel (business-rules.md §2).
 * Works out what the host owes at the moment of cancelling, then compares it with what they've paid.
 */
export function cancellationOutcome(c: CancellationInput, cfg: Config): { refundCents: number; stillOwedCents: number } {
  const [dep, pre, day] = paymentSchedule(c.totalCents, { partyDate: c.partyDate, bookedAt: c.bookedAt }, cfg);
  const rules = cfg.cancellation;
  const freeUntil = c.bookedAt.getTime() + rules.full_refund_within_hours_of_booking * 3600_000;
  const partyStart = localDateTime(c.partyDate, "00:00", cfg.timezone);
  const preStart = localDateTime(shiftDate(c.partyDate, -cfg.host_payments.schedule[1].due_days_before), "00:00", cfg.timezone);
  const t = c.cancelledAt.getTime();

  let owed: number;
  if (t < freeUntil) owed = 0;
  else if (t < preStart.getTime()) owed = dep.amountCents;
  else if (t < partyStart.getTime())
    owed = dep.amountCents + pre.amountCents - pctOf(pre.amountCents, rules.refund_pct_of_pre_party_payment_default);
  else owed = dep.amountCents + pre.amountCents + (rules.party_day_payment_still_owed ? day.amountCents : 0);

  return {
    refundCents: Math.max(0, c.paidCents - owed),
    stillOwedCents: Math.max(0, owed - c.paidCents),
  };
}
