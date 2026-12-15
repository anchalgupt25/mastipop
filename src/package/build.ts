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
  /** Founder's level for this pro in this category; null = not set (ranks with standard). */
  level?: ProLevel | null;
  /** Founder's tags for this pro in this category, "type:word". Only style and best_for count here. */
  tags?: string[];
  /** When this pro was last given a job (ISO), for rotation; null = never. */
  lastOfferedAt?: string | null;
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
  /** Pros already taken at an overlapping time on the party date (§1.4 rule 8). */
  busyVendorIds?: ReadonlySet<string>;
}

/** Founder levels, best first (decisions 2026-12-10). Unset ranks with standard. */
export const PRO_LEVELS = ["premium", "standard", "budget", "trial"] as const;
export type ProLevel = (typeof PRO_LEVELS)[number];
const levelRank = (l: ProLevel | null | undefined) => (l ? PRO_LEVELS.length - PRO_LEVELS.indexOf(l) : PRO_LEVELS.length - 1);

/** The words a pro's style and best-for tags are matched against: the theme, ideas and who the party is for. */
export function briefStyleWords(b: Brief): string {
  const bits = [b.theme, b.ideas?.text, ...(b.loves ?? [])];
  if (b.occasion === "baby_shower") bits.push("baby shower");
  const age = b.child?.age_turning;
  if (age === 1) bits.push("1st birthday", "first birthday");
  if (age && age <= 4) bits.push("toddlers");
  if (age && age >= 6) bits.push("big kids");
  if ((b.kids ?? 0) >= 25) bits.push("large parties");
  return bits.filter(Boolean).join(" · ").toLowerCase();
}

/** How many of a pro's style and best-for tags match this party (§1.4 rule 5, step 2). */
export function styleMatch(tags: readonly string[] | undefined, words: string): number {
  let n = 0;
  for (const t of tags ?? []) {
    const [type, ...rest] = t.split(":");
    const word = rest.join(":").trim().toLowerCase();
    if ((type === "style" || type === "best_for") && word && words.includes(word)) n++;
  }
  return n;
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
  /** Founder tie-breaks (§1.4 rule 5): style tags matched, level rank (higher better), last job given. */
  style?: number;
  levelRank?: number;
  lastOfferedAt?: string | null;
  /** Flow 10: this line is a pro's quote on the family's own picture. */
  quote?: { requestId: string; photoId: string; answer: "as_is" | "with_changes"; closeness: "same" | "close" | "different"; changes: string | null };
  /** Flow 10: decor quoted in two sizes. The family picks one; neither is preselected. */
  sizes?: LineSize[];
  /** The size the family picked; null until they do (the line is priced at the smaller one meanwhile). */
  size?: LineSize["key"] | null;
  /** Shown switched off unless the family adds it (flow 10: photography). */
  addOn?: boolean;
}

export interface LineSize {
  key: "backdrop_cents" | "full_cents";
  label: string;
  quoteCents: number;
  hostLineCents: number;
  vendorOfferCents: number;
  /** The fuller size, marked "Our pick" (never preselected). */
  ourPick: boolean;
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
  /** Flow 10: extras offered switched off (photography), each priced. On = also in lines. */
  addOns?: PricedOption[];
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

/** Why an offer can't go in this party's package (§1.4 rule 8), in the founder's words. Empty = eligible. */
export function blockers(o: Offer, area: Category, b: Brief, ctx: BuildContext, venueCity: string | null): string[] {
  const studio = atStudio(area);
  const kids = studio ? (b.glam?.wanted ? b.glam.people : 1) : (b.kids ?? 0);
  const out: string[] = [];
  if (!studio && !servesVenue(o, venueCity)) out.push(`Doesn't serve ${venueCity ?? b.zip ?? "the venue"}`);
  if (ctx.busyVendorIds?.has(o.vendorId)) out.push("Busy that day");
  if (!studio && o.maxKids !== null && kids > o.maxKids) out.push(`Up to ${o.maxKids} kids`);
  const lead = Math.max(o.leadTimeDays ?? 0, o.pkg.leadTimeDays ?? 0);
  if (b.date && lead > daysBetween(ctx.today, b.date)) out.push(`Needs ${lead} days' notice`);
  return out;
}

/**
 * Price one offer for this party, or null if it isn't eligible (§1.4 rule 8, §1.1 quote guard).
 * `force` (founder's pick in /ops) prices it anyway past the soft checks; the quote guard and the
 * baker permit rule are never skipped (hard rule 11).
 */
export function price(o: Offer, area: Category, b: Brief, ctx: BuildContext, venueCity: string | null, why: string[], mustHave: boolean, fit: number, force = false): PricedOption | null {
  const studio = atStudio(area);
  // Makeup and hair are per person (the glam count), at the pro's place: no venue reach, no travel fee.
  const kids = studio ? (b.glam?.wanted ? b.glam.people : 1) : (b.kids ?? 0);
  if (!force && blockers(o, area, b, ctx, venueCity).length) return null;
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
    style: styleMatch(o.tags, briefStyleWords(b)),
    levelRank: levelRank(o.level),
    lastOfferedAt: o.lastOfferedAt ?? null,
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

/**
 * The pick for one area (§1.4 rule 5, decisions 2026-12-10): best fit with the host's asks; then only
 * options within the area's target (or the cheapest if none are); then the founder's style tags; then
 * the founder's level; then the fullest package; then rotation (least recently given a job first).
 */
export function choose(options: PricedOption[], targetCents: number, area: Category, b: Brief): PricedOption {
  const sameFit = bestFit(options);
  // Return gifts follow the host's own per-gift amount (§1.4 rule 10), not a budget share.
  if (area === "return_gifts" && b.return_gifts?.per_gift_budget_cents && b.kids) targetCents = b.return_gifts.per_gift_budget_cents * b.kids;
  const fitting = sameFit.filter((o) => o.hostLineCents <= targetCents);
  if (!fitting.length) {
    const cheapest = Math.min(...sameFit.map((o) => o.hostLineCents));
    return pickBy(sameFit.filter((o) => o.hostLineCents === cheapest));
  }
  return pickBy(fitting);
}

const keepMax = (list: PricedOption[], f: (o: PricedOption) => number) => {
  const top = Math.max(...list.map(f));
  return list.filter((o) => f(o) === top);
};

function pickBy(list: PricedOption[]): PricedOption {
  let l = keepMax(list, (o) => o.style ?? 0);
  l = keepMax(l, (o) => o.levelRank ?? 0);
  l = keepMax(l, (o) => o.hostLineCents);
  // Rotation: never given a job first, then the longest ago; the package id keeps it repeatable.
  return [...l].sort((x, y) => (x.lastOfferedAt ?? "").localeCompare(y.lastOfferedAt ?? "") || x.pkgId.localeCompare(y.pkgId))[0];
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
      lines = lines.map((l) => (l.area === a ? pickBy(bestFit(all.get(a)!).filter((o) => o.hostLineCents === minOf(a))) : l));
    }
  }

  const n = ctx.config.package.other_options_per_line;
  const options: BuiltPackage["options"] = {};
  for (const l of lines) options[l.area] = all.get(l.area)!.filter((o) => o.pkgId !== l.pkgId).slice(0, n);

  // Flow 10: photography as an add-on, switched off, unless they said they don't need it or have it.
  const addOns: PricedOption[] = [];
  const photoWish = priorityOf(b, "photography")?.wish;
  if (!lines.some((l) => l.area === "photography") && !leftOut.some((l) => l.area === "photography") && !["dont_want", "sorted"].includes(photoWish ?? "")) {
    const photo = optionsFor("photography", offers, b, ctx, venueCity).filter((o) => !o.mustHave);
    if (photo.length) addOns.push({ ...pickBy(keepMin(photo, (o) => o.hostLineCents)), addOn: true, why: [PHOTO_ADDON_LINE] });
  }

  return { status: "ok", lines, options, leftOut, budgetCents: budget, budgetFirm: firm, ...totals(lines, ctx.config, budget), ...(addOns.length ? { addOns } : {}) };
}

export const PHOTO_ADDON_LINE = "Your decor and setup will look beautiful. They deserve to be captured well.";

const keepMin = (list: PricedOption[], f: (o: PricedOption) => number) => {
  const low = Math.min(...list.map(f));
  return list.filter((o) => f(o) === low);
};

/** The family picks a decor size (flow 10). Only on a line quoted in sizes. */
export function chooseSize(p: BuiltPackage, area: Category, key: LineSize["key"], cfg: Config): BuiltPackage {
  const line = p.lines.find((l) => l.area === area);
  const size = line?.sizes?.find((s) => s.key === key);
  if (!line || !size) throw new Error(`no size ${key} for ${area}`);
  const next: PricedOption = { ...line, size: key, quoteCents: size.quoteCents, hostLineCents: size.hostLineCents, vendorOfferCents: size.vendorOfferCents };
  const lines = p.lines.map((l) => (l.area === area ? next : l));
  return { ...p, lines, ...totals(lines, cfg, p.budgetCents) };
}

/** Switch an add-on on (it becomes a line) or off. */
export function setAddOn(p: BuiltPackage, area: Category, on: boolean, cfg: Config): BuiltPackage {
  const addOn = p.addOns?.find((a) => a.area === area);
  if (!addOn) throw new Error(`no add-on for ${area}`);
  const without = p.lines.filter((l) => l.area !== area);
  const lines = on ? [...without, addOn].sort((x, y) => AREA_ORDER.indexOf(x.area) - AREA_ORDER.indexOf(y.area)) : without;
  return { ...p, lines, ...totals(lines, cfg, p.budgetCents) };
}

/** A line still waiting for the family to pick a size. */
export const needsSize = (l: PricedOption) => (l.sizes?.length ?? 0) > 1 && !l.size;

/** The host picks another option for one line. Totals are worked out again; nothing else changes. */
export function swapOption(p: BuiltPackage, area: Category, pkgId: string, cfg: Config): BuiltPackage {
  const current = p.lines.find((l) => l.area === area);
  const next = p.options[area]?.find((o) => o.pkgId === pkgId);
  if (!current || !next) throw new Error(`no option ${pkgId} for ${area}`);
  const lines = p.lines.map((l) => (l.area === area ? next : l));
  const options = { ...p.options, [area]: [current, ...p.options[area]!.filter((o) => o.pkgId !== pkgId)].sort((x, y) => x.hostLineCents - y.hostLineCents) };
  return { ...p, lines, options, ...totals(lines, cfg, p.budgetCents) };
}


/** One pro option the founder can pick for an area in /ops, with what stands in the way, if anything. */
export interface Candidate {
  option: PricedOption;
  /** Mia would have picked from these (eligible and matches the host's asks). */
  eligible: boolean;
  /** Why not, in the founder's words: soft checks the founder may override. */
  blockers: string[];
}

/**
 * Every priced option for an area, eligible ones first, for the founder's assign or replace in /ops.
 * Options failing the quote guard or the baker permit rule are left out: those are never overridden.
 */
export function candidatesFor(area: Category, offers: Offer[], b: Brief, ctx: BuildContext): Candidate[] {
  const venueCity = cityForZip(b.zip);
  const service = AREA_TO_SERVICE[area];
  const eligible = optionsFor(area, offers, b, ctx, venueCity);
  const seen = new Set(eligible.map((o) => o.pkgId));
  const out: Candidate[] = eligible.map((option) => ({ option, eligible: true, blockers: [] }));
  for (const o of offers) {
    if (o.service !== service || seen.has(o.pkg.id)) continue;
    const opt = price(o, area, b, ctx, venueCity, [], priorityOf(b, area)?.wish === "must_have", 0, true);
    if (!opt) continue;
    const why = blockers(o, area, b, ctx, venueCity);
    out.push({ option: opt, eligible: false, blockers: why.length ? why : ["Doesn't match what the host asked for"] });
  }
  return out;
}

/** Put the founder's pick in for one area (replacing the line, or filling an area that had no pro). */
export function setLine(p: BuiltPackage, option: PricedOption, cfg: Config): BuiltPackage {
  const has = p.lines.some((l) => l.area === option.area);
  const lines = has ? p.lines.map((l) => (l.area === option.area ? option : l)) : [...p.lines, option].sort((x, y) => AREA_ORDER.indexOf(x.area) - AREA_ORDER.indexOf(y.area));
  const leftOut = p.leftOut.filter((l) => l.area !== option.area);
  const options = { ...p.options, [option.area]: (p.options[option.area] ?? []).filter((o) => o.pkgId !== option.pkgId) };
  return { ...p, lines, leftOut, options, ...totals(lines, cfg, p.budgetCents) };
}

/** Take an area out of the package; the host sees "We're finding you a …" (§1.4 rule 12). */
export function clearLine(p: BuiltPackage, area: Category, cfg: Config): BuiltPackage {
  const lines = p.lines.filter((l) => l.area !== area);
  const leftOut: LeftOut[] = [...p.leftOut.filter((l) => l.area !== area), { area, reason: "no_pro" }];
  const options = { ...p.options };
  delete options[area];
  return { ...p, lines, leftOut, options, ...totals(lines, cfg, p.budgetCents) };
}
