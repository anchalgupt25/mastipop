// The rate card (business-rules §1.3): one row per package with a price rule (Flat, Tiered,
// Per head or Hourly), in the same shape as the pilot rate-card sheet. Money in integer cents.
import { z } from "zod";
import { packagePrice, type PriceRule } from "@/money";

export const PRICE_RULES = ["flat", "tiered", "per_head", "hourly"] as const;
export type PriceRuleName = (typeof PRICE_RULES)[number];
export const TIERS = ["simple", "standard", "premium", "grand"] as const;

export interface PackageInput {
  name: string;
  tier?: (typeof TIERS)[number] | null;
  includes?: string | null;
  priceRule: PriceRuleName;
  baseCents?: number | null;
  capKids?: number | null;
  extraPerKidCents?: number | null;
  rateCents?: number | null;
  minHours?: number | null;
  extras?: string | null;
  themeable?: boolean | null;
  leadTimeDays?: number | null;
  publicPriceCents?: number | null;
  /** Activities only (step 1t): the extra when the pro brings kids' tables and chairs. */
  seatingExtraCents?: number | null;
}

const PRICE_MSG = "Please give the price as a whole number of cents above zero.";
const cents = () => z.number({ error: PRICE_MSG }).int(PRICE_MSG).positive(PRICE_MSG).max(10_000_000, PRICE_MSG);

export const packageSchema = z
  .object({
    name: z.string({ error: "Please give the package a name." }).trim().min(1, "Please give the package a name.").max(80),
    tier: z.enum(TIERS).nullish(),
    includes: z.string().trim().max(500).nullish(),
    priceRule: z.enum(PRICE_RULES),
    baseCents: cents().nullish(),
    capKids: z.number().int().positive("How many kids is that for?").max(500).nullish(),
    extraPerKidCents: z.number().int().nonnegative(PRICE_MSG).nullish(),
    rateCents: cents().nullish(),
    minHours: z.number().positive().max(12).nullish(),
    extras: z.string().trim().max(300).nullish(),
    themeable: z.boolean().nullish(),
    leadTimeDays: z.number().int().min(0).max(90).nullish(),
    publicPriceCents: cents().nullish(),
    seatingExtraCents: z
      .number({ error: "Please give the extra for kids' tables and chairs as a whole number of cents above zero." })
      .int("Please give the extra for kids' tables and chairs as a whole number of cents above zero.")
      .positive("Please give the extra for kids' tables and chairs as a whole number of cents above zero.")
      .max(10_000_000)
      .nullish(),
  })
  .superRefine((p, ctx) => {
    const need = (v: unknown, message: string) => {
      if (v === undefined || v === null) ctx.addIssue({ code: "custom", message });
    };
    if (p.priceRule === "flat") need(p.baseCents, "What's the price for this package?");
    if (p.priceRule === "tiered") {
      need(p.baseCents, "What's the base price?");
      need(p.capKids, "Up to how many kids is the base price for?");
      need(p.extraPerKidCents, "What do you charge per extra kid?");
    }
    if (p.priceRule === "per_head") need(p.rateCents, "What's the price per kid?");
    if (p.priceRule === "hourly") {
      need(p.rateCents, "What's your hourly rate?");
      need(p.minHours, "What's the minimum number of hours?");
    }
  });

export type CheckedPackage = z.infer<typeof packageSchema>;

export function checkPackage(input: unknown): { ok: true; value: CheckedPackage } | { ok: false; reason: string } {
  const r = packageSchema.safeParse(input);
  return r.success ? { ok: true, value: r.data } : { ok: false, reason: r.error.issues[0].message };
}

const quoteOf = (p: PackageInput) => (p.priceRule === "flat" || p.priceRule === "tiered" ? p.baseCents! : p.rateCents!);

export function toPriceRule(p: PackageInput): PriceRule {
  switch (p.priceRule) {
    case "flat":
      return { rule: "flat", baseCents: p.baseCents! };
    case "tiered":
      return { rule: "tiered", baseCents: p.baseCents!, capKids: p.capKids!, extraPerKidCents: p.extraPerKidCents! };
    case "per_head":
      return { rule: "per_head", rateCents: p.rateCents! };
    case "hourly":
      return { rule: "hourly", rateCents: p.rateCents!, minHours: p.minHours! };
  }
}

export function examplePriceCents(p: PackageInput, ask: { kids?: number; hours?: number }): number {
  return packagePrice(toPriceRule(p), ask);
}

/** In the chat path the vendor tells us their normal price, so that price is their public price. */
export function publicPriceCents(p: PackageInput): number {
  return p.publicPriceCents ?? quoteOf(p);
}

/** The quote guard (business-rules §1.1): a MastiPop quote may never be above the public price. */
export function quoteAbovePublic(p: PackageInput): boolean {
  return quoteOf(p) > publicPriceCents(p);
}

export const dollars = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** The price in words, as the vendor and Mia see it. */
export function describePrice(p: PackageInput, area?: string): string {
  const main = mainPrice(p, area);
  if (!p.seatingExtraCents) return main;
  // Both prices (step 1t): a flat price adds up; other rules say the extra on its own.
  return p.priceRule === "flat"
    ? `${main}; ${dollars(p.baseCents! + p.seatingExtraCents)} with kids' tables and chairs`
    : `${main}; ${dollars(p.seatingExtraCents)} more with kids' tables and chairs`;
}

function mainPrice(p: PackageInput, area?: string): string {
  // Makeup and hair are priced per person (a mom, an aunt), not per kid.
  const who = area === "makeup" || area === "hair" ? "person" : "kid";
  switch (p.priceRule) {
    case "flat":
      return `${dollars(p.baseCents!)} flat${p.capKids ? `, up to ${p.capKids} kids` : ""}`;
    case "tiered":
      return `${dollars(p.baseCents!)} up to ${p.capKids} kids, then ${dollars(p.extraPerKidCents!)} per extra kid`;
    case "per_head":
      return `${dollars(p.rateCents!)} per ${who}`;
    case "hourly":
      return `${dollars(p.rateCents!)} an hour, ${p.minHours} hour minimum`;
  }
}
