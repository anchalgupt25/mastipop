// Building the one package (business-rules §1.4). Pure code: the brief and the eligible pros' price
// rows in, priced lines out. Mia never sets or changes a number here (hard rules 1, 2 and 11).
import type { Config } from "@/config";
import { cityForZip } from "@/geo/zip-city";
import type { Brief, Category } from "@/intake/fields";
import { planningFee, priceLine, splitByRatings, type BakerPermit } from "@/money";
import { describePrice, examplePriceCents, quoteAbovePublic, type PackageInput } from "@/vendor/rate-card";
import type { ServiceCategory } from "@/vendor/categories";
import { ACTIVITY_TO_SPECIALTY, AREA_LABEL, AREA_TO_SERVICE, STUDIO_PACKAGE_AREAS } from "./areas";

/** One priced row a pro offers: their package plus what's needed to check it fits. */
export interface Offer {
  vendorId: string;
  displayName: string;
  sample: boolean;
  bakerPermit: BakerPermit | null;
  /** Founding pro: no commission while the party is booked before this local date (YYYY-MM-DD). */
  foundingUntil: string | null;
  /** The pro's own city. For makeup and hair it's where the family goes. */
  city: string | null;
  /** Cities the pro serves; empty when they gave a distance instead. */
  cities: string[];
  areaMiles: number | null;
  travelFeeRule: { free_cities?: string[]; fee_outside_cents?: number } | null;
  service: ServiceCategory;
  specialties: string[];
  maxKids: number | null;
  leadTimeDays: number | null;
  pkg: {
    id: string;
    name: string;
    includes: string | null;
    priceRule: PackageInput["priceRule"];
    baseCents: number | null;
    capKids: number | null;
    extraPerKidCents: number | null;
    rateCents: number | null;
    minHours: number | null;
    publicPriceCents: number | null;
    leadTimeDays: number | null;
  };
}

export interface BuildContext {
  /** YYYY-MM-DD in America/Los_Angeles. */
  today: string;
  config: Config;
}

/** A priced choice for one area. The chosen one is a line; the others are offered as options. */
export interface PricedOption {
  area: Category;
  label: string;
  vendorId: string;
  displayName: string;
  sample: boolean;
  pkgId: string;
  name: string;
  includes: string | null;
  priceWords: string;
  /** Makeup and hair: the pro's city, where the family goes before the party (never the address). */
  where: string | null;
  travelFeeCents: number;
  quoteCents: number;
  hostLineCents: number;
  vendorOfferCents: number;
  paidDirect: boolean;
  why: string[];
  mustHave: boolean;
  /** How well it matches what the host asked for (activities: their ranking). Higher is better. */
  fit: number;
}

export type LeftOut =
  | { area: Category; reason: "budget"; addBackCents: number }
  | { area: Category; reason: "no_pro" | "host_buys" | "host_brings" };

export interface BuiltPackage {
  status: "ok";
  lines: PricedOption[];
  options: Partial<Record<Category, PricedOption[]>>;
  leftOut: LeftOut[];
  totalCents: number;
  feeCents: number;
  paidDirectCents: number;
  collectedCents: number;
  budgetCents: number | null;
  budgetFirm: boolean | null;
  /** How far the total is over the budget (0 when within). */
  overBudgetCents: number;
}

export type BuildResult =
  | BuiltPackage
  | { status: "over_budget"; budgetCents: number; gapCents: number; mustHaves: { area: Category; minCents: number }[] }
  | { status: "nothing_asked" };

const AREA_ORDER: Category[] = ["decor", "activities", "cake", "photography", "return_gifts", "rentals", "makeup", "hair"];
const atStudio = (area: Category) => STUDIO_PACKAGE_AREAS.includes(area);

/** How a line is rated and whether it's a must: makeup and hair (step 6d) are a nice-to-have. */
const priorityOf = (b: Brief, area: Category) => (b.priorities as Partial<Record<Category, { wish: string; rating?: number }>> | undefined)?.[area];

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Which areas go in, and which are left out because the host is handling them. */
function areasAsked(b: Brief): { included: Category[]; leftOut: LeftOut[] } {
  const included: Category[] = [];
  const leftOut: LeftOut[] = [];
  for (const area of AREA_ORDER) {
    if (atStudio(area)) {
      if (b.glam?.wanted && b.glam.services.includes(area as "makeup" | "hair")) included.push(area);
      continue;
    }
    const wish = priorityOf(b, area)?.wish;
    if (wish !== "must_have" && wish !== "nice_to_have") continue;
    if (area === "return_gifts" && b.return_gifts?.style === "host_buys") {
      leftOut.push({ area, reason: "host_buys" });
      continue;
    }
    if (area === "cake" && b.cake?.style === "own") {
      leftOut.push({ area, reason: "host_brings" });
      continue;
    }
    included.push(area);
  }
  return { included, leftOut };
}

function servesVenue(o: Offer, venueCity: string | null): boolean {
  if (o.cities.length) return venueCity !== null && o.cities.includes(venueCity);
  return o.areaMiles !== null && o.areaMiles > 0;
}

function travelFee(o: Offer, venueCity: string | null): number {
  const r = o.travelFeeRule;
  if (!r) return 0;
  if (venueCity && (r.free_cities ?? []).includes(venueCity)) return 0;
  return r.fee_outside_cents ?? 0;
}

/** Price one offer for this party, or null if it isn't eligible (§1.4 rule 8, §1.1 quote guard). */
function price(o: Offer, area: Category, b: Brief, ctx: BuildContext, venueCity: string | null, why: string[], mustHave: boolean, fit: number): PricedOption | null {
  const studio = atStudio(area);
  // Makeup and hair are per person (the glam count), at the pro's place: no venue reach, no travel fee.
  const kids = studio ? (b.glam?.wanted ? b.glam.people : 1) : (b.kids ?? 0);
  if (!studio && !servesVenue(o, venueCity)) return null;
  if (!studio && o.maxKids !== null && kids > o.maxKids) return null;
  const lead = Math.max(o.leadTimeDays ?? 0, o.pkg.leadTimeDays ?? 0);
  if (b.date && lead > daysBetween(ctx.today, b.date)) return null;
  const input: PackageInput = { ...o.pkg };
  if (quoteAbovePublic(input)) return null;
  const fee = studio ? 0 : travelFee(o, venueCity);
  const quoteCents = examplePriceCents(input, { kids, hours: ctx.config.package.default_hours }) + fee;
  const priced = priceLine({ quoteCents, category: o.service === "cake" ? "cake" : o.service, bakerPermit: o.bakerPermit ?? undefined, founding: o.foundingUntil !== null && ctx.today < o.foundingUntil }, ctx.config);
  if (!priced.eligible) return null;
  return {
    area,
    label: AREA_LABEL[area],
    vendorId: o.vendorId,
    displayName: o.displayName,
    sample: o.sample,
    pkgId: o.pkg.id,
    name: o.pkg.name,
    includes: o.pkg.includes,
    priceWords: describePrice(input, area) + (fee ? `, plus ${dollarsShort(fee)} travel` : ""),
    where: studio ? o.city : null,
    travelFeeCents: fee,
    quoteCents,
    hostLineCents: priced.hostLineCents,
    vendorOfferCents: priced.vendorOfferCents,
    paidDirect: priced.paidDirect === true,
    why,
    mustHave,
    fit,
  };
}

const dollarsShort = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** What a bakery package is, from its name: cupcakes, a cake, or something else (a dessert table). */
function cakeKind(name: string): "cupcakes" | "cake" | "other" {
  if (/cupcake/i.test(name)) return "cupcakes";
  if (/dessert|cookie|pops|mithai/i.test(name)) return "other";
  return /cake/i.test(name) ? "cake" : "other";
}

/** Every eligible, priced option for one area, with its reasons from the brief. Best fit first, then cheapest. */
function optionsFor(area: Category, offers: Offer[], b: Brief, ctx: BuildContext, venueCity: string | null): PricedOption[] {
  const mustHave = priorityOf(b, area)?.wish === "must_have";
  const service = AREA_TO_SERVICE[area];
  const out: PricedOption[] = [];
  for (const o of offers) {
    if (o.service !== service) continue;
    const why: string[] = [];
    let fit = 0;
    if (area === "cake" && b.cake?.diet?.includes("eggless")) {
      if (!o.specialties.includes("eggless")) continue;
      why.push("Eggless, as you asked");
    }
    if (area === "activities" && b.activities?.ranked?.length) {
      const ranked = b.activities.ranked;
      const i = ranked.findIndex((a) => a.id && o.specialties.includes(ACTIVITY_TO_SPECIALTY[a.id] ?? a.id));
      if (i < 0) continue;
      fit = ranked.length - i;
      why.push(`${ranked[i].name}, your ${["first", "second", "third", "fourth", "fifth", "sixth"][i]} pick`);
    }
    if (area === "cake" && b.cake?.style) {
      // Match the kind of cake they asked for: cupcakes, or a cake (theme or simple).
      const kind = cakeKind(o.pkg.name);
      const wanted = b.cake.style === "cupcakes" ? "cupcakes" : "cake";
      if (kind === wanted) fit += 1;
      if (kind === "cake" && b.cake.style === "theme" && b.theme) why.push(`A ${b.theme} theme cake`);
      if (kind === "cupcakes" && wanted === "cupcakes") why.push("Cupcakes, as you asked");
    }
    if (area === "decor" && b.theme) why.push(`Set up in your ${b.theme} theme`);
    if (area === "return_gifts" && b.return_gifts?.style) {
      // Theme gifts for a theme ask, everyday gifts for a generic one.
      const theme = /theme/i.test(o.pkg.name);
      if (theme === (b.return_gifts.style === "theme")) fit += 1;
      if (theme && b.return_gifts.style === "theme" && b.theme) why.push(`${titleCase(b.theme)} theme gifts, one for each kid`);
    }
    if (atStudio(area) && b.glam?.wanted) {
      // Closer is easier: a pro in the party's city fits best.
      if (o.city && venueCity && o.city === venueCity) fit += 1;
      why.push(`For ${b.glam.people} ${b.glam.people === 1 ? "person" : "people"}, as you asked`);
    }
    if (mustHave) why.push(`You said ${AREA_LABEL[area].toLowerCase()} is a must`);
    const opt = price(o, area, b, ctx, venueCity, why, mustHave, fit);
    if (opt) out.push(opt);
  }
  return out.sort((x, y) => y.fit - x.fit || x.hostLineCents - y.hostLineCents);
}

/** The best option at or under the target: best fit first, then the most that fits the target. */
function choose(options: PricedOption[], targetCents: number, area: Category, b: Brief): PricedOption {
  const sameFit = bestFit(options);
  // Return gifts follow the host's own per-gift amount (§1.4 rule 10), not a budget share.
  if (area === "return_gifts" && b.return_gifts?.per_gift_budget_cents && b.kids) targetCents = b.return_gifts.per_gift_budget_cents * b.kids;
  const fitting = sameFit.filter((o) => o.hostLineCents <= targetCents);
  return fitting.length ? fitting.reduce((a, o) => (o.hostLineCents > a.hostLineCents ? o : a)) : sameFit.reduce((a, o) => (o.hostLineCents < a.hostLineCents ? o : a));
}

/** The options that match the host's wishes best (for activities, their highest-ranked pick a pro covers). */
function bestFit(options: PricedOption[]): PricedOption[] {
  return options.filter((o) => o.fit === options[0].fit);
}

function rating(b: Brief, area: Category): number {
  const p = priorityOf(b, area);
  return p?.rating ?? (p?.wish === "must_have" ? 4 : 3);
}

function totals(lines: PricedOption[], cfg: Config, budgetCents: number | null) {
  const lineSum = lines.reduce((s, l) => s + l.hostLineCents, 0);
  const feeCents = planningFee(lineSum, cfg);
  const totalCents = lineSum + feeCents;
  const paidDirectCents = lines.filter((l) => l.paidDirect).reduce((s, l) => s + l.hostLineCents, 0);
  return { totalCents, feeCents, paidDirectCents, collectedCents: totalCents - paidDirectCents, overBudgetCents: budgetCents ? Math.max(0, totalCents - budgetCents) : 0 };
}

export function buildPackage(b: Brief, offers: Offer[], ctx: BuildContext): BuildResult {
  const { included, leftOut } = areasAsked(b);
  if (!included.length && !leftOut.length) return { status: "nothing_asked" };
  const venueCity = cityForZip(b.zip);
  const budget = b.budget_cents ?? null;
  const firm = b.budget_firm ?? null;

  const all = new Map<Category, PricedOption[]>();
  for (const area of included) {
    const opts = optionsFor(area, offers, b, ctx, venueCity);
    if (opts.length) all.set(area, opts);
    else leftOut.push({ area, reason: "no_pro" });
  }
  const minOf = (area: Category) => Math.min(...bestFit(all.get(area)!).map((o) => o.hostLineCents));
  const areas = [...all.keys()];
  const must = areas.filter((a) => priorityOf(b, a)?.wish === "must_have");
  let extras = areas.filter((a) => !must.includes(a));

  // Must-haves first. If they alone break a firm budget, no package is built (P11).
  const mustMin = must.reduce((s, a) => s + minOf(a), 0);
  if (budget !== null && firm && mustMin > budget) {
    return { status: "over_budget", budgetCents: budget, gapCents: mustMin - budget, mustHaves: must.map((a) => ({ area: a, minCents: minOf(a) })) };
  }

  // If minimums don't fit, drop the lowest-rated extra and say what adding it back costs (rule 4).
  if (budget !== null) {
    const byRating = [...extras].sort((x, y) => rating(b, x) - rating(b, y));
    while (byRating.length && mustMin + byRating.reduce((s, a) => s + minOf(a), 0) > budget) {
      const dropped = byRating.shift()!;
      leftOut.push({ area: dropped, reason: "budget", addBackCents: minOf(dropped) });
    }
    extras = extras.filter((a) => byRating.includes(a));
  }

  // Minimums, then a share of what's left by rating (rule 3).
  const chosenAreas = AREA_ORDER.filter((a) => must.includes(a) || extras.includes(a));
  const minSum = chosenAreas.reduce((s, a) => s + minOf(a), 0);
  const left = budget !== null ? Math.max(0, budget - minSum) : 0;
  const shares = splitByRatings(left, chosenAreas.map((a) => rating(b, a)), ctx.config);
  let lines = chosenAreas.map((a, i) => choose(all.get(a)!, minOf(a) + shares[i], a, b));

  // A firm budget is never exceeded: step lines down to their cheapest until it fits.
  if (budget !== null && firm) {
    for (const a of [...chosenAreas].sort((x, y) => rating(b, x) - rating(b, y))) {
      if (totals(lines, ctx.config, budget).totalCents <= budget) break;
      lines = lines.map((l) => (l.area === a ? bestFit(all.get(a)!).find((o) => o.hostLineCents === minOf(a))! : l));
    }
  }

  const n = ctx.config.package.other_options_per_line;
  const options: BuiltPackage["options"] = {};
  for (const l of lines) options[l.area] = all.get(l.area)!.filter((o) => o.pkgId !== l.pkgId).slice(0, n);

  return { status: "ok", lines, options, leftOut, budgetCents: budget, budgetFirm: firm, ...totals(lines, ctx.config, budget) };
}

/** The host picks another option for one line. Totals are worked out again; nothing else changes. */
export function swapOption(p: BuiltPackage, area: Category, pkgId: string, cfg: Config): BuiltPackage {
  const current = p.lines.find((l) => l.area === area);
  const next = p.options[area]?.find((o) => o.pkgId === pkgId);
  if (!current || !next) throw new Error(`no option ${pkgId} for ${area}`);
  const lines = p.lines.map((l) => (l.area === area ? next : l));
  const options = { ...p.options, [area]: [current, ...p.options[area]!.filter((o) => o.pkgId !== pkgId)].sort((x, y) => x.hostLineCents - y.hostLineCents) };
  return { ...p, lines, options, ...totals(lines, cfg, p.budgetCents) };
}

