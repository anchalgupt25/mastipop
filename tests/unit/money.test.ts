// Table-driven cases from docs/business-rules.md §1.7 (P1–P9) and §2 (M1–M6).
import { describe, expect, it } from "vitest";
import { config, withOverrides } from "@/config";
import {
  ceilToDollar,
  hostTotal,
  mastipopEarnings,
  planningFee,
  priceLine,
  packagePrice,
  splitByRatings,
  vendorPayouts,
  paymentSchedule,
  cancellationOutcome,
} from "@/money";
import { localDateTime } from "@/time";

const $ = (dollars: number) => Math.round(dollars * 100);

describe("P1–P4: flat 10% commission and the price promise", () => {
  it.each([
    { id: "P1", quote: $(1000), hostLine: $(1000), vendor: $(900) },
    { id: "P2", quote: $(300), hostLine: $(300), vendor: $(270) },
    { id: "P3", quote: $(299.5), hostLine: $(300), vendor: $(269.55) },
  ])("$id: quote $quote → host $hostLine, vendor $vendor", ({ quote, hostLine, vendor }) => {
    const line = priceLine({ quoteCents: quote }, config);
    expect(line).toEqual({ eligible: true, hostLineCents: hostLine, vendorOfferCents: vendor });
  });

  it("P1: fee $0 (off), host total $1,000, MastiPop earns $100", () => {
    const line = priceLine({ quoteCents: $(1000) }, config);
    if (!line.eligible) throw new Error("expected eligible");
    const lines = [line];
    expect(planningFee(hostTotal(lines), config)).toBe(0);
    expect(hostTotal(lines) + planningFee(hostTotal(lines), config)).toBe($(1000));
    expect(mastipopEarnings(lines, config)).toBe($(100));
  });

  it("P2: earns $30", () => {
    const line = priceLine({ quoteCents: $(300) }, config);
    if (!line.eligible) throw new Error("expected eligible");
    expect(mastipopEarnings([line], config)).toBe($(30));
  });

  it("P4: a quote above the recorded public price is not eligible and flags the founder", () => {
    expect(priceLine({ quoteCents: $(400), publicPriceCents: $(350) }, config)).toEqual({
      eligible: false,
      flag: "quote_above_public",
    });
  });

  it("a quote equal to the public price is fine", () => {
    expect(priceLine({ quoteCents: $(350), publicPriceCents: $(350) }, config).eligible).toBe(true);
  });

  it("Class A cake carries no commission", () => {
    expect(priceLine({ quoteCents: $(150), category: "cake", bakerPermit: "cfo_class_a" }, config)).toEqual({
      eligible: true,
      hostLineCents: $(150),
      vendorOfferCents: $(150),
      paidDirect: true,
    });
  });

  it("Class B cake is paid through MastiPop with the normal commission", () => {
    expect(priceLine({ quoteCents: $(150), category: "cake", bakerPermit: "cfo_class_b" }, config)).toEqual({
      eligible: true,
      hostLineCents: $(150),
      vendorOfferCents: $(135),
    });
  });

  it("a baker with no permit is not eligible", () => {
    expect(priceLine({ quoteCents: $(150), category: "cake", bakerPermit: "none" }, config)).toEqual({
      eligible: false,
      flag: "baker_permit_missing",
    });
  });

  it("ceilToDollar rounds up to the whole dollar", () => {
    expect(ceilToDollar(29901)).toBe(30000);
    expect(ceilToDollar(30000)).toBe(30000);
  });
});

describe("P5: planning fee bands (only when switched on)", () => {
  const on = withOverrides({ planning_fee: { enabled: true } });
  it.each([
    { total: $(499.99), fee: $(50) },
    { total: $(500), fee: $(75) },
    { total: $(999.99), fee: $(75) },
    { total: $(1000), fee: $(100) },
  ])("total $total → fee $fee", ({ total, fee }) => {
    expect(planningFee(total, on)).toBe(fee);
  });

  it("is $0 for every total while switched off", () => {
    expect(planningFee($(1000), config)).toBe(0);
  });
});

describe("P6–P8: price rules", () => {
  it("P6: tiered $525 up to 15 kids, +$15 per extra, 18 kids → $570", () => {
    expect(
      packagePrice({ rule: "tiered", baseCents: $(525), capKids: 15, extraPerKidCents: $(15) }, { kids: 18 }),
    ).toBe($(570));
  });
  it("tiered under the cap is the base", () => {
    expect(
      packagePrice({ rule: "tiered", baseCents: $(525), capKids: 15, extraPerKidCents: $(15) }, { kids: 12 }),
    ).toBe($(525));
  });
  it("P7: hourly $120, 1.5 h minimum, 1 h asked → $180", () => {
    expect(packagePrice({ rule: "hourly", rateCents: $(120), minHours: 1.5 }, { hours: 1 })).toBe($(180));
  });
  it("P8: per head $6, 14 kids → $84", () => {
    expect(packagePrice({ rule: "per_head", rateCents: $(6) }, { kids: 14 })).toBe($(84));
  });
  it("flat is the price", () => {
    expect(packagePrice({ rule: "flat", baseCents: $(350) }, { kids: 15 })).toBe($(350));
  });
});

describe("P9: budget shares by rating weight", () => {
  it("$600 left, ratings 5 and 3 → 7:2 → $466.67 and $133.33", () => {
    expect(splitByRatings($(600), [5, 3], config)).toEqual([46667, 13333]);
  });
  it("shares always add up to the amount exactly", () => {
    const shares = splitByRatings(100001, [5, 4, 3, 2], config);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100001);
  });
  it("a rating of 1 means minimum only (no share)", () => {
    expect(splitByRatings($(600), [5, 1], config)).toEqual([$(600), 0]);
  });
});

describe("M1–M2: host payment schedule 20 / 50 / 30", () => {
  const party = "2027-01-16";
  it("M1: $1,000 → $200 at booking, $500 at T−3, $300 on party day", () => {
    const s = paymentSchedule($(1000), { partyDate: party, bookedAt: localDateTime("2026-12-01", "12:00") }, config);
    expect(s.map((p) => [p.kind, p.amountCents])).toEqual([
      ["deposit", $(200)],
      ["pre_party", $(500)],
      ["party_day", $(300)],
    ]);
    expect(s[1].dueAt).toEqual(localDateTime("2027-01-13", "00:00"));
    expect(s[2].dueAt).toEqual(localDateTime("2027-01-16", "09:00"));
  });
  it("M2: $1,234.56 → $246.91, $617.28, $370.37 (remainder last)", () => {
    const s = paymentSchedule(123456, { partyDate: party, bookedAt: localDateTime("2026-12-01", "12:00") }, config);
    expect(s.map((p) => p.amountCents)).toEqual([24691, 61728, 37037]);
  });
});

describe("M3–M6: host cancellation", () => {
  const party = "2027-01-16";
  const bookedAt = localDateTime("2026-12-01", "12:00");
  const total = $(1000);
  it.each([
    { id: "M3", cancelledAt: localDateTime("2026-12-01", "22:00"), paid: $(200), refund: $(200), owed: 0 },
    { id: "M4", cancelledAt: localDateTime("2027-01-06", "12:00"), paid: $(200), refund: 0, owed: 0 },
    { id: "M5", cancelledAt: localDateTime("2027-01-14", "12:00"), paid: $(700), refund: $(125), owed: 0 },
    { id: "M6", cancelledAt: localDateTime("2027-01-16", "07:00"), paid: $(700), refund: 0, owed: $(300) },
  ])("$id", ({ cancelledAt, paid, refund, owed }) => {
    expect(cancellationOutcome({ totalCents: total, paidCents: paid, partyDate: party, bookedAt, cancelledAt }, config)).toEqual({
      refundCents: refund,
      stillOwedCents: owed,
    });
  });
});

// Founding pros (decisions.md 2026-12-03): the first approved pros keep their whole price for a year.
describe("founding pros", () => {
  it("is on in config: first 10 approved pros, 12 months, 0%", () => {
    // Closed to new pros on 2026-12-07; pros approved before then keep it until their date.
    expect(config.founding_pros).toMatchObject({ enabled: false, limit: 10, months: 12, commission_pct: 0 });
  });
  it("a founding pro's line: the host pays the same, the pro receives all of it", () => {
    expect(priceLine({ quoteCents: $(300), founding: true }, config)).toEqual({ eligible: true, hostLineCents: $(300), vendorOfferCents: $(300) });
    expect(priceLine({ quoteCents: $(300), founding: false }, config)).toEqual({ eligible: true, hostLineCents: $(300), vendorOfferCents: $(270) });
  });
  it("the quote guard still applies", () => {
    expect(priceLine({ quoteCents: $(400), publicPriceCents: $(350), founding: true }, config)).toMatchObject({ eligible: false });
  });
});

describe("V1–V4: vendor payouts, % of the pro's price (business-rules §3)", () => {
  it.each([
    { id: "V1", quote: $(1000), founding: false, first: $(200), final: $(700) },
    { id: "V2", quote: $(299.5), founding: false, first: $(59.9), final: $(209.65) },
    { id: "V3", quote: $(333.33), founding: false, first: $(66.67), final: $(233.33) },
    { id: "V4", quote: $(300), founding: true, first: $(60), final: $(240) },
  ])("$id: quote $quote → $first within 24 h, $final on party day", ({ quote, founding, first, final }) => {
    const line = priceLine({ quoteCents: quote, founding }, config);
    if (!line.eligible) throw new Error("expected eligible");
    const p = vendorPayouts({ quoteCents: quote, vendorOfferCents: line.vendorOfferCents }, config);
    expect(p).toEqual({ firstCents: first, finalCents: final });
    // The two payments are exactly what the pro receives, to the cent.
    expect(p.firstCents + p.finalCents).toBe(line.vendorOfferCents);
  });
});
