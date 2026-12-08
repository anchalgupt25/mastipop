// The pilot rate-card workbook ("MastiPop vendor rate card": Vendors and Options tabs), read from and
// written back to CSV with the same column headers, so a download can be edited and uploaded again.
// Prices are always the pro's public price (business-rules §1.1): the host pays exactly that.
import type { Config } from "@/config";
import { ZIP_CITIES, cityForZip } from "@/geo/zip-city";
import { pctOf, type BakerPermit } from "@/money";
import { normaliseDestination } from "@/auth/vendor";
import type { ServiceCategory } from "@/vendor/categories";
import { checkPackage, examplePriceCents, PRICE_RULES, TIERS, type PackageInput } from "@/vendor/rate-card";
import { parseCsv, toCsv, withHeaders } from "./csv";

export const VENDOR_COLUMNS = [
  "Vendor ID",
  "Business name",
  "Contact name",
  "Phone (with country code)",
  "Email",
  "Instagram or website",
  "Main category",
  "Areas served (cities or ZIPs)",
  "Travel or delivery fee",
  "Usual lead time (days)",
  "Baker permit",
  "Open to custom or themed work?",
  "Rate card link",
  "Notes",
] as const;

export const OPTION_COLUMNS = [
  "Vendor ID",
  "Vendor (auto)",
  "Category",
  "Option name",
  "Tier",
  "What's included",
  "Good for (kids or servings, up to)",
  "Ages (e.g. 3–8)",
  "Duration (minutes)",
  "Price rule",
  "Public price ($)",
  "Extra per kid over the limit ($)",
  "Minimum hours",
  "Extras and their prices",
  "Can match a theme?",
  "Lead time (days)",
  "Photo 1 link",
  "Photo 2 link",
  "Photo 3 link",
  "OK to show photos to parents?",
  "Price for example party ($)",
  "Vendor receives ($)",
  "Notes",
] as const;

/** The sheet's category list → the service category, plus what that kind of work tells us. */
export const SHEET_CATEGORIES: Record<string, { service: ServiceCategory; specialties: string[] }> = {
  "Balloons & decor": { service: "decor", specialties: [] },
  "Cakes & desserts": { service: "cake", specialties: [] },
  "Kids' activities": { service: "activity", specialties: [] },
  "Party games": { service: "activity", specialties: ["party_games"] },
  "Crafts & workshops": { service: "activity", specialties: ["craft_workshops"] },
  Entertainers: { service: "activity", specialties: ["shows"] },
  "Face painting & henna": { service: "activity", specialties: [] },
  "Photo & video": { service: "photography", specialties: [] },
  "Return gifts": { service: "return_gift", specialties: [] },
  Rentals: { service: "rental", specialties: [] },
  "Party makeup": { service: "makeup", specialties: [] },
  "Party hair styling": { service: "hair", specialties: [] },
};

/** The default sheet label for a service category (for rows added in /ops rather than imported). */
export const SHEET_LABEL_FOR: Record<ServiceCategory, string> = {
  decor: "Balloons & decor",
  cake: "Cakes & desserts",
  activity: "Kids' activities",
  photography: "Photo & video",
  return_gift: "Return gifts",
  rental: "Rentals",
  makeup: "Party makeup",
  hair: "Party hair styling",
};

/** Words in an option's name or what's included → specialties, so a host's asks can match it. */
const KEYWORDS: [RegExp, string][] = [
  [/balloon (garland|arch)|garland|arch/i, "balloon_garlands"],
  [/balloon wall/i, "balloon_walls"],
  [/bouquet/i, "balloon_bouquets"],
  [/flower|floral/i, "florals"],
  [/backdrop/i, "backdrops"],
  [/full venue|whole venue|venue decor/i, "full_venue"],
  [/entrance|welcome board/i, "entrance_boards"],
  [/centrepiece|centerpiece/i, "table_centrepieces"],
  [/cake table/i, "cake_table"],
  [/mandap|stage/i, "mandap_stage"],
  [/slime/i, "slime"],
  [/craft|diy|workshop|sand art|plush/i, "craft_workshops"],
  [/paint(ing)? (class|party|canvas)|canvas/i, "painting"],
  [/face ?paint/i, "face_painting"],
  [/henna|mehndi/i, "henna"],
  [/glitter/i, "glitter_tattoos"],
  [/games?\b|treasure hunt/i, "party_games"],
  [/magic/i, "magic"],
  [/puppet|bubble|science|story/i, "shows"],
  [/dance|music|zumba/i, "music_dance"],
  [/balloon twist|balloon animal/i, "balloon_twisting"],
  [/character|princess|superhero/i, "characters"],
  [/photo booth/i, "photo_booth"],
  [/photo|photograph/i, "event_photos"],
  [/video|film/i, "video"],
  [/reel/i, "reels"],
  [/cupcake/i, "cupcakes"],
  [/dessert table/i, "dessert_tables"],
  [/theme cake|tier/i, "theme_cakes"],
  [/eggless/i, "eggless"],
  [/bounce|jumper/i, "bounce_houses"],
  [/table|chair/i, "tables_chairs"],
  [/tent|canopy/i, "tents"],
];

export function specialtiesFrom(sheetCategory: string, ...text: (string | null | undefined)[]): string[] {
  const words = text.filter(Boolean).join(" ");
  const out = new Set(SHEET_CATEGORIES[sheetCategory]?.specialties ?? []);
  const service = SHEET_CATEGORIES[sheetCategory]?.service;
  for (const [re, id] of KEYWORDS) {
    if (!re.test(words)) continue;
    // A decorator's "cake table" isn't a bakery, and a bakery's "tier" isn't a decor tier.
    if (id === "tables_chairs" && service !== "rental") continue;
    if (["cupcakes", "dessert_tables", "theme_cakes", "eggless"].includes(id) && service !== "cake") continue;
    if (id === "cake_table" && service !== "decor") continue;
    out.add(id);
  }
  return [...out];
}

// ---------- reading cells ----------

const yes = (v: string) => (v ? /^(y|yes|true|✓)$/i.test(v.trim()) : null);
const yesNo = (b: boolean | null | undefined) => (b === null || b === undefined ? "" : b ? "Yes" : "No");

/** "$1,200", "180", "12.50" → cents; "" → null; anything else → NaN. */
export function dollarsToCents(v: string): number | null {
  const t = v.replace(/[$,\s]/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return Number.NaN;
  return Math.round(Number(t) * 100);
}

const centsToDollars = (c: number | null | undefined) => (c === null || c === undefined ? "" : (c / 100).toFixed(c % 100 ? 2 : 0));

function intOrNull(v: string): number | null {
  if (!v.trim()) return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : Number.NaN;
}

const PERMITS: Record<string, BakerPermit | null> = {
  "": null,
  "not a baker": null,
  "cfo class a": "cfo_class_a",
  "cfo class b": "cfo_class_b",
  "retail or commercial permit": "retail_permit",
  "none yet": "none",
};
const PERMIT_LABEL: Record<BakerPermit, string> = { cfo_class_a: "CFO Class A", cfo_class_b: "CFO Class B", retail_permit: "Retail or commercial permit", none: "None yet" };

const RULES: Record<string, (typeof PRICE_RULES)[number]> = { flat: "flat", tiered: "tiered", "per head": "per_head", hourly: "hourly" };
const RULE_LABEL: Record<(typeof PRICE_RULES)[number], string> = { flat: "Flat", tiered: "Tiered", per_head: "Per head", hourly: "Hourly" };

/** "Fremont, Milpitas", "94536–94539, 95035", "within 20 miles" → cities and/or a distance. */
export function parseAreas(v: string): { cities: string[]; miles: number | null; unknown: string[] } {
  const cities = new Set<string>();
  const unknown: string[] = [];
  let miles: number | null = null;
  for (const raw of v.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/(\d+)\s*(mi|mile)/i);
    if (m) {
      miles = Number(m[1]);
      continue;
    }
    if (/bay area|anywhere/i.test(raw)) {
      miles = miles ?? 40;
      continue;
    }
    const range = raw.match(/^(\d{5})\s*[–—-]\s*(\d{5})$/);
    const zips = range ? Array.from({ length: Math.min(Number(range[2]) - Number(range[1]) + 1, 100) }, (_, i) => String(Number(range[1]) + i)) : /^\d{5}$/.test(raw) ? [raw] : null;
    if (zips) {
      const found = zips.map(cityForZip).filter((c): c is string => !!c);
      if (found.length) found.forEach((c) => cities.add(c));
      else unknown.push(raw);
      continue;
    }
    const city = ZIP_CITIES.find((c) => c.toLowerCase() === raw.toLowerCase());
    if (city) cities.add(city);
    else unknown.push(raw);
  }
  return { cities: [...cities], miles, unknown };
}

/** "Free within 15 miles", "$15 delivery", "Free in Fremont, $20 outside" → a travel fee rule, keeping the words. */
export function parseTravel(v: string): { free_cities?: string[]; free_miles?: number; fee_outside_cents?: number; note?: string } | null {
  const t = v.trim();
  if (!t) return null;
  const rule: { free_cities?: string[]; free_miles?: number; fee_outside_cents?: number; note?: string } = { note: t };
  const miles = t.match(/(\d+)\s*(mi|mile)/i);
  if (/free/i.test(t) && miles) rule.free_miles = Number(miles[1]);
  const free = ZIP_CITIES.filter((c) => /free/i.test(t) && new RegExp(`\\b${c}\\b`, "i").test(t));
  if (free.length) rule.free_cities = free;
  const fee = t.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  if (fee) rule.fee_outside_cents = Math.round(Number(fee[1]) * 100);
  return rule;
}

// ---------- the two tabs ----------

export interface SheetPro {
  sheetId: string;
  businessName: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  link: string | null;
  mainCategory: string;
  areasText: string;
  cities: string[];
  miles: number | null;
  travelText: string;
  travel: ReturnType<typeof parseTravel>;
  leadTimeDays: number | null;
  bakerPermit: BakerPermit | null;
  openToCustom: boolean | null;
  rateCardLink: string | null;
  notes: string | null;
}

export interface SheetOption {
  sheetId: string;
  sheetCategory: string;
  service: ServiceCategory;
  specialties: string[];
  name: string;
  tier: (typeof TIERS)[number] | null;
  includes: string | null;
  capKids: number | null;
  agesText: string;
  ages: { min?: number; max?: number } | null;
  durationMin: number | null;
  priceRule: (typeof PRICE_RULES)[number];
  publicCents: number;
  extraPerKidCents: number | null;
  minHours: number | null;
  extras: string | null;
  themeable: boolean | null;
  leadTimeDays: number | null;
  photoLinks: string[];
  photosOk: boolean;
  notes: string | null;
}

export interface RowProblem {
  tab: "Vendors" | "Options";
  row: number;
  message: string;
}

function missingColumns(headers: string[], wanted: readonly string[], tab: RowProblem["tab"]): RowProblem[] {
  const have = new Set(headers.map((h) => h.toLowerCase()));
  const need = tab === "Vendors" ? ["Vendor ID", "Business name", "Main category"] : ["Vendor ID", "Category", "Option name", "Price rule", "Public price ($)"];
  return need.filter((c) => !have.has(c.toLowerCase())).map((c) => ({ tab, row: 1, message: `The "${c}" column is missing. Use the columns from the rate card sheet.` }));
}

const get = (r: Record<string, string>, col: string) => {
  const key = Object.keys(r).find((k) => k.toLowerCase() === col.toLowerCase());
  return key ? r[key] : "";
};

const isExample = (r: Record<string, string>) => /^example\b/i.test(get(r, "Business name")) || /example row/i.test(get(r, "Notes"));

export function readVendorsCsv(text: string): { pros: SheetPro[]; problems: RowProblem[]; skipped: number } {
  const { headers, records } = withHeaders(parseCsv(text));
  const problems = missingColumns(headers, VENDOR_COLUMNS, "Vendors");
  if (problems.length) return { pros: [], problems, skipped: 0 };
  const pros: SheetPro[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  records.forEach((r, i) => {
    const row = i + 2;
    const bad = (message: string) => problems.push({ tab: "Vendors", row, message });
    if (isExample(r)) {
      skipped++;
      return;
    }
    const sheetId = get(r, "Vendor ID");
    const businessName = get(r, "Business name");
    if (!sheetId && !businessName) return;
    if (!sheetId) return bad("Add a Vendor ID (like V03).");
    if (seen.has(sheetId)) return bad(`Vendor ID ${sheetId} is used twice.`);
    seen.add(sheetId);
    if (!businessName) return bad("Add the business name.");
    const mainCategory = get(r, "Main category");
    if (!SHEET_CATEGORIES[mainCategory]) return bad(`"${mainCategory}" isn't one of the sheet's categories.`);
    const phoneRaw = get(r, "Phone (with country code)");
    const phone = phoneRaw ? normaliseDestination("sms", phoneRaw) : null;
    if (phoneRaw && !phone) return bad("The phone needs a country code, like +1 408 555 0101.");
    const emailRaw = get(r, "Email");
    const email = emailRaw ? normaliseDestination("email", emailRaw) : null;
    if (emailRaw && !email) return bad("That email doesn't look right.");
    const permitRaw = get(r, "Baker permit").toLowerCase();
    if (!(permitRaw in PERMITS)) return bad(`"${get(r, "Baker permit")}" isn't one of the permit choices.`);
    const areasText = get(r, "Areas served (cities or ZIPs)");
    const areas = parseAreas(areasText);
    if (!areas.cities.length && !areas.miles) return bad("Add the cities or ZIPs they serve, or a distance like 20 miles.");
    if (areas.unknown.length) bad(`We couldn't place ${areas.unknown.map((u) => `"${u}"`).join(", ")}; the other areas are saved.`);
    const lead = intOrNull(get(r, "Usual lead time (days)"));
    if (Number.isNaN(lead)) return bad("Lead time should be a number of days.");
    const travelText = get(r, "Travel or delivery fee");
    pros.push({
      sheetId,
      businessName,
      contactName: get(r, "Contact name") || null,
      phone,
      email,
      link: get(r, "Instagram or website") || null,
      mainCategory,
      areasText,
      cities: areas.cities,
      miles: areas.miles,
      travelText,
      travel: parseTravel(travelText),
      leadTimeDays: lead,
      bakerPermit: PERMITS[permitRaw],
      openToCustom: yes(get(r, "Open to custom or themed work?")),
      rateCardLink: get(r, "Rate card link") || null,
      notes: get(r, "Notes") || null,
    });
  });
  return { pros, problems, skipped };
}

export function readOptionsCsv(text: string): { options: SheetOption[]; problems: RowProblem[]; skipped: number } {
  const { headers, records } = withHeaders(parseCsv(text));
  const problems = missingColumns(headers, OPTION_COLUMNS, "Options");
  if (problems.length) return { options: [], problems, skipped: 0 };
  const options: SheetOption[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  records.forEach((r, i) => {
    const row = i + 2;
    const bad = (message: string) => problems.push({ tab: "Options", row, message });
    const name = get(r, "Option name");
    const sheetId = get(r, "Vendor ID");
    if (!name && !sheetId) return;
    if (/example row/i.test(get(r, "Notes")) || /^example\b/i.test(get(r, "Vendor (auto)"))) {
      skipped++;
      return;
    }
    if (!sheetId) return bad("Add the Vendor ID this option belongs to.");
    if (!name) return bad("Add the option name.");
    const sheetCategory = get(r, "Category");
    const cat = SHEET_CATEGORIES[sheetCategory];
    if (!cat) return bad(`"${sheetCategory}" isn't one of the sheet's categories.`);
    const key = `${sheetId}|${cat.service}|${name.toLowerCase()}`;
    if (seen.has(key)) return bad(`"${name}" is listed twice for ${sheetId}.`);
    seen.add(key);
    const priceRule = RULES[get(r, "Price rule").toLowerCase()];
    if (!priceRule) return bad("Price rule should be Flat, Tiered, Per head or Hourly.");
    const publicCents = dollarsToCents(get(r, "Public price ($)"));
    if (publicCents === null || Number.isNaN(publicCents) || publicCents <= 0) return bad("Add the public price in dollars, like 350.");
    const extra = dollarsToCents(get(r, "Extra per kid over the limit ($)"));
    if (Number.isNaN(extra)) return bad("Extra per kid should be in dollars, like 15.");
    const cap = intOrNull(get(r, "Good for (kids or servings, up to)"));
    const minHours = intOrNull(get(r, "Minimum hours"));
    const duration = intOrNull(get(r, "Duration (minutes)"));
    const lead = intOrNull(get(r, "Lead time (days)"));
    if ([cap, minHours, duration, lead].some((n) => Number.isNaN(n))) return bad("Kids, minutes, hours and days should be numbers.");
    const tierRaw = get(r, "Tier").toLowerCase();
    if (tierRaw && !(TIERS as readonly string[]).includes(tierRaw)) return bad("Tier should be Simple, Standard, Premium or Grand.");
    const includes = get(r, "What's included") || null;
    const input: PackageInput = {
      name,
      priceRule,
      baseCents: priceRule === "flat" || priceRule === "tiered" ? publicCents : null,
      rateCents: priceRule === "per_head" || priceRule === "hourly" ? publicCents : null,
      capKids: cap,
      extraPerKidCents: extra,
      minHours,
      publicPriceCents: publicCents,
    };
    const checked = checkPackage(input);
    if (!checked.ok) return bad(checked.reason);
    const agesText = get(r, "Ages (e.g. 3–8)");
    const photoLinks = ["Photo 1 link", "Photo 2 link", "Photo 3 link"].map((c) => get(r, c)).filter(Boolean);
    const ages = agesText.match(/(\d+)\s*[–—-]\s*(\d+)/);
    options.push({
      sheetId,
      sheetCategory,
      service: cat.service,
      specialties: specialtiesFrom(sheetCategory, name, includes, get(r, "Notes")),
      name,
      tier: (tierRaw || null) as SheetOption["tier"],
      includes,
      capKids: cap,
      agesText,
      ages: ages ? { min: Number(ages[1]), max: Number(ages[2]) } : null,
      durationMin: duration,
      priceRule,
      publicCents,
      extraPerKidCents: extra,
      minHours,
      extras: get(r, "Extras and their prices") || null,
      themeable: yes(get(r, "Can match a theme?")),
      leadTimeDays: lead,
      photoLinks,
      // Only with the pro's OK, and only when there's a photo to show (hard rule 10).
      photosOk: photoLinks.length > 0 && yes(get(r, "OK to show photos to parents?")) === true,
      notes: get(r, "Notes") || null,
    });
  });
  return { options, problems, skipped };
}

export function writeVendorsCsv(pros: SheetPro[]): string {
  return toCsv([
    [...VENDOR_COLUMNS],
    ...pros.map((p) => [
      p.sheetId,
      p.businessName,
      p.contactName,
      p.phone,
      p.email,
      p.link,
      p.mainCategory,
      p.areasText,
      p.travelText,
      p.leadTimeDays,
      p.bakerPermit ? PERMIT_LABEL[p.bakerPermit] : p.mainCategory === "Cakes & desserts" ? "" : "Not a baker",
      yesNo(p.openToCustom),
      p.rateCardLink,
      p.notes,
    ]),
  ]);
}

/** The example columns are worked out, as in the sheet: the sheet's example party, and what the pro receives after commission. */
export function writeOptionsCsv(options: SheetOption[], pros: Record<string, { name: string; bakerPermit: BakerPermit | null }>, cfg: Config): string {
  const example = { kids: cfg.package.example_party_kids, hours: cfg.package.default_hours };
  return toCsv([
    [...OPTION_COLUMNS],
    ...options.map((o) => {
      const input: PackageInput = {
        name: o.name,
        priceRule: o.priceRule,
        baseCents: o.priceRule === "flat" || o.priceRule === "tiered" ? o.publicCents : null,
        rateCents: o.priceRule === "per_head" || o.priceRule === "hourly" ? o.publicCents : null,
        capKids: o.capKids,
        extraPerKidCents: o.extraPerKidCents,
        minHours: o.minHours,
      };
      const ok = checkPackage(input).ok;
      const examplePrice = ok ? examplePriceCents(input, example) : null;
      const classA = o.service === "cake" && pros[o.sheetId]?.bakerPermit === "cfo_class_a";
      const pct = classA ? cfg.commission.class_a_cake_pct : cfg.commission.vendor_pct;
      const receives = examplePrice === null ? null : examplePrice - pctOf(examplePrice, pct);
      return [
        o.sheetId,
        pros[o.sheetId]?.name ?? "",
        o.sheetCategory,
        o.name,
        o.tier ? o.tier.charAt(0).toUpperCase() + o.tier.slice(1) : "",
        o.includes,
        o.capKids,
        o.agesText,
        o.durationMin,
        RULE_LABEL[o.priceRule],
        centsToDollars(o.publicCents),
        centsToDollars(o.extraPerKidCents),
        o.minHours,
        o.extras,
        yesNo(o.themeable),
        o.leadTimeDays,
        o.photoLinks[0] ?? "",
        o.photoLinks[1] ?? "",
        o.photoLinks[2] ?? "",
        o.photoLinks.length ? yesNo(o.photosOk) : "",
        centsToDollars(examplePrice),
        centsToDollars(receives),
        o.notes,
      ];
    }),
  ]);
}
