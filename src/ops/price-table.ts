// The pilot price table (slice 7a): pros and their prices, added in /ops by hand or from the
// rate-card workbook. Writes the same vendors / vendor_services / vendor_packages rows the pro app
// and the package builder use, so every price a host sees traces to a row here.
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { opsAudit, vendorPackages, vendorServices, vendorSources, vendors } from "@/db/schema";
import type { BakerPermit } from "@/money";
import { transition } from "@/state/transition";
import { VENDOR_CHIPS, type ServiceCategory } from "@/vendor/categories";
import { detectSource } from "@/vendor/sources";
import { SHEET_CATEGORIES, SHEET_LABEL_FOR, type RowProblem, type SheetOption, type SheetPro } from "./rate-card-sheet";

const agesOf = (t: string | null) => {
  const m = t?.match(/(\d+)\s*[–—-]\s*(\d+)/);
  return m ? { min: Number(m[1]), max: Number(m[2]) } : null;
};

/** "return_gifts" (a pro-app chip) → "Return gifts" (the workbook's words). */
const labelForChip = (chip: string | undefined) => {
  const c = VENDOR_CHIPS.find((x) => x.id === chip || x.subtype === chip);
  return c ? SHEET_LABEL_FOR[c.category] : (chip ?? "");
};

const subtypeFor = (service: ServiceCategory) => VENDOR_CHIPS.find((c) => c.category === service)!.subtype;

export interface ProRow {
  id: string;
  sheetId: string | null;
  name: string;
  category: string;
  cities: string[];
  miles: number | null;
  state: string;
  sample: boolean;
  prices: number;
}

/** Pros added in /ops (they have a Vendor ID), then the local sample pros. */
export async function listPros(db: Database): Promise<ProRow[]> {
  const rows = await db
    .select({
      id: vendors.id,
      sheetId: vendors.sheetId,
      name: sql<string>`coalesce(${vendors.businessName}, ${vendors.displayName}, 'Unnamed pro')`,
      sheetCategory: vendors.sheetCategory,
      categories: vendors.categories,
      area: vendors.serviceArea,
      state: vendors.onboardingState,
      sample: vendors.sample,
      prices: sql<number>`(select count(*)::int from ${vendorPackages} p join ${vendorServices} s on s.id = p.service_id where s.vendor_id = "vendors"."id")`,
    })
    .from(vendors)
    .where(sql`${vendors.sheetId} is not null`) // sample pros have S01–S20; a row with no ID is never shown
    .orderBy(asc(vendors.sample), asc(vendors.sheetId), asc(vendors.businessName));
  return rows.map((r) => ({
    id: r.id,
    sheetId: r.sheetId,
    name: r.name,
    category: r.sheetCategory ?? labelForChip(r.categories[0]),
    cities: r.area?.cities ?? [],
    miles: r.area?.miles ?? null,
    state: r.state,
    sample: r.sample,
    prices: r.prices,
  }));
}

// ---------- the price table as workbook rows ----------

/** Pros added in /ops (they have a Vendor ID) and their options, as workbook rows. Sample pros only when asked (never in a download). */
export async function sheetRows(
  db: Database,
  opts: { includeSample?: boolean } = {},
): Promise<{ pros: SheetPro[]; options: SheetOption[]; permits: Record<string, { name: string; bakerPermit: BakerPermit | null }> }> {
  const vs = await db
    .select()
    .from(vendors)
    .where(and(sql`${vendors.sheetId} is not null`, ...(opts.includeSample ? [] : [eq(vendors.sample, false)])))
    .orderBy(asc(vendors.sheetId));
  if (!vs.length) return { pros: [], options: [], permits: {} };
  const ids = vs.map((v) => v.id);
  const sources = await db.select().from(vendorSources).where(inArray(vendorSources.vendorId, ids));
  const pkgs = await db
    .select({ p: vendorPackages, s: vendorServices })
    .from(vendorPackages)
    .innerJoin(vendorServices, eq(vendorServices.id, vendorPackages.serviceId))
    .where(inArray(vendorServices.vendorId, ids))
    .orderBy(asc(vendorPackages.createdAt), asc(vendorPackages.id));
  const sheetIdOf = new Map(vs.map((v) => [v.id, v.sheetId!]));
  const pros: SheetPro[] = vs.map((v) => {
    const mine = sources.filter((s) => s.vendorId === v.id);
    const lead = pkgs.find((k) => k.s.vendorId === v.id)?.s.leadTimeDays ?? null;
    return {
      sheetId: v.sheetId!,
      businessName: v.businessName ?? v.displayName ?? "",
      contactName: v.contactName,
      phone: v.phone,
      email: v.email,
      link: mine.find((s) => s.kind !== "ratecard")?.urlOrFile ?? null,
      mainCategory: v.sheetCategory ?? SHEET_LABEL_FOR[(v.categories[0] as ServiceCategory) ?? "decor"] ?? "",
      areasText: v.serviceArea?.note ?? (v.serviceArea?.cities ?? []).join(", "),
      cities: v.serviceArea?.cities ?? [],
      miles: v.serviceArea?.miles ?? null,
      travelText: v.travelFeeRule?.note ?? "",
      travel: v.travelFeeRule ?? null,
      leadTimeDays: lead,
      bakerPermit: (v.bakerPermit as BakerPermit | null) ?? null,
      openToCustom: v.openToCustom,
      rateCardLink: mine.find((s) => s.kind === "ratecard")?.urlOrFile ?? null,
      notes: v.notes,
    };
  });
  const options: SheetOption[] = pkgs.map(({ p, s }) => ({
    sheetId: sheetIdOf.get(s.vendorId)!,
    sheetCategory: p.sheetCategory ?? SHEET_LABEL_FOR[s.category],
    service: s.category,
    specialties: p.specialties,
    name: p.name,
    tier: p.tier,
    includes: p.includes,
    capKids: p.capKids,
    agesText: p.agesText ?? "",
    ages: agesOf(p.agesText),
    durationMin: p.durationMin,
    priceRule: p.priceRule,
    publicCents: p.publicPriceCents ?? (p.priceRule === "flat" || p.priceRule === "tiered" ? p.baseCents! : p.rateCents!),
    extraPerKidCents: p.extraPerKidCents,
    minHours: p.minHours,
    extras: p.extras,
    themeable: p.themeable,
    leadTimeDays: p.leadTimeDays,
    photoLinks: p.photoLinks,
    photosOk: p.photosOk,
    notes: p.notes,
  }));
  const permits = Object.fromEntries(vs.map((v) => [v.sheetId!, { name: v.businessName ?? "", bakerPermit: (v.bakerPermit as BakerPermit | null) ?? null }]));
  return { pros, options, permits };
}

// ---------- import: preview, then apply ----------

export interface ImportPlan {
  pros: { add: SheetPro[]; update: SheetPro[] };
  options: { add: SheetOption[]; update: SheetOption[] };
  problems: RowProblem[];
}

const optKey = (sheetId: string, service: string, name: string) => `${sheetId}|${service}|${name.trim().toLowerCase()}`;

/** What an import would change, without changing anything. */
export async function planImport(db: Database, pros: SheetPro[], options: SheetOption[], problems: RowProblem[] = []): Promise<ImportPlan> {
  const existing = await sheetRows(db, { includeSample: true });
  const known = new Set(existing.pros.map((p) => p.sheetId));
  const inFile = new Set(pros.map((p) => p.sheetId));
  const existingOpts = new Set(existing.options.map((o) => optKey(o.sheetId, o.service, o.name)));
  const plan: ImportPlan = { pros: { add: [], update: [] }, options: { add: [], update: [] }, problems: [...problems] };
  for (const p of pros) (known.has(p.sheetId) ? plan.pros.update : plan.pros.add).push(p);
  // A phone or email already used by another pro would clash.
  const contacts = pros.flatMap((p) => [p.phone, p.email].filter(Boolean) as string[]);
  if (contacts.length) {
    const taken = await db
      .select({ sheetId: vendors.sheetId, phone: vendors.phone, email: vendors.email })
      .from(vendors)
      .where(sql`${vendors.phone} in ${contacts} or ${vendors.email} in ${contacts}`);
    for (const t of taken) {
      const clash = pros.find((p) => p.sheetId !== t.sheetId && ((p.phone && p.phone === t.phone) || (p.email && p.email === t.email)));
      if (clash) plan.problems.push({ tab: "Vendors", row: 0, message: `${clash.sheetId}: that phone or email already belongs to another pro.` });
    }
  }
  for (const o of options) {
    if (!inFile.has(o.sheetId) && !known.has(o.sheetId)) {
      plan.problems.push({ tab: "Options", row: 0, message: `"${o.name}" is for ${o.sheetId}, who isn't on the Vendors tab.` });
      continue;
    }
    (existingOpts.has(optKey(o.sheetId, o.service, o.name)) ? plan.options.update : plan.options.add).push(o);
  }
  return plan;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function audit(tx: Tx, actor: string, action: string, entity: string, entityId: string | null, detail: Record<string, unknown>) {
  await tx.insert(opsAudit).values({ actor, action, entity, entityId, detail });
}

async function writePro(tx: Tx, p: SheetPro, actor: string): Promise<string> {
  const service = SHEET_CATEGORIES[p.mainCategory].service;
  const values = {
    businessName: p.businessName,
    displayName: p.businessName,
    contactName: p.contactName,
    phone: p.phone,
    email: p.email,
    sheetCategory: p.mainCategory,
    categories: [subtypeFor(service)],
    serviceArea: { ...(p.cities.length ? { cities: p.cities } : {}), ...(p.miles ? { miles: p.miles } : {}), note: p.areasText },
    travelFeeRule: p.travel,
    bakerPermit: p.bakerPermit,
    openToCustom: p.openToCustom,
    notes: p.notes,
  };
  const [found] = await tx.select({ id: vendors.id }).from(vendors).where(eq(vendors.sheetId, p.sheetId));
  let id = found?.id;
  if (id) {
    await tx.update(vendors).set(values).where(eq(vendors.id, id));
    await audit(tx, actor, "pro_updated", "vendor", id, { sheet_id: p.sheetId });
  } else {
    const [created] = await tx.insert(vendors).values({ ...values, sheetId: p.sheetId }).returning({ id: vendors.id, version: vendors.version });
    id = created.id;
    // Pilot pros are confirmed by the founder by phone; recorded as a founder override with the reason.
    await transition(tx as unknown as Database, { entity: "vendor", id, to: "APPROVED", actor: "founder", expectedVersion: created.version, force: true, reason: `Pilot pro added in /ops by ${actor} from their rate card` });
    await audit(tx, actor, "pro_added", "vendor", id, { sheet_id: p.sheetId });
  }
  await tx.delete(vendorSources).where(and(eq(vendorSources.vendorId, id), inArray(vendorSources.kind, ["instagram", "facebook", "website", "ratecard"])));
  if (p.link) {
    const kind = detectSource(p.link)?.kind ?? "website";
    await tx.insert(vendorSources).values({ vendorId: id, kind: kind === "instagram" || kind === "facebook" ? kind : "website", urlOrFile: p.link });
  }
  if (p.rateCardLink) await tx.insert(vendorSources).values({ vendorId: id, kind: "ratecard", urlOrFile: p.rateCardLink });
  return id;
}

async function serviceFor(tx: Tx, vendorId: string, service: ServiceCategory, leadTimeDays: number | null): Promise<string> {
  const subtype = subtypeFor(service);
  const [s] = await tx.select({ id: vendorServices.id }).from(vendorServices).where(and(eq(vendorServices.vendorId, vendorId), eq(vendorServices.category, service), eq(vendorServices.subtype, subtype)));
  if (s) {
    await tx.update(vendorServices).set({ status: "confirmed", leadTimeDays }).where(eq(vendorServices.id, s.id));
    return s.id;
  }
  const [created] = await tx.insert(vendorServices).values({ vendorId, category: service, subtype, status: "confirmed", leadTimeDays }).returning({ id: vendorServices.id });
  return created.id;
}

async function writeOption(tx: Tx, vendorId: string, o: SheetOption, lead: number | null, actor: string, source: "import" | "ops") {
  const serviceId = await serviceFor(tx, vendorId, o.service, lead);
  const perUnit = o.priceRule === "per_head" || o.priceRule === "hourly";
  const values = {
    name: o.name,
    tier: o.tier,
    includes: o.includes,
    priceRule: o.priceRule,
    baseCents: perUnit ? null : o.publicCents,
    rateCents: perUnit ? o.publicCents : null,
    capKids: o.capKids,
    extraPerKidCents: o.extraPerKidCents,
    minHours: o.minHours,
    publicPriceCents: o.publicCents,
    extras: o.extras,
    themeable: o.themeable,
    leadTimeDays: o.leadTimeDays,
    specialties: o.specialties,
    sheetCategory: o.sheetCategory,
    agesText: o.agesText || null,
    durationMin: o.durationMin,
    photoLinks: o.photoLinks,
    photosOk: o.photosOk,
    notes: o.notes,
    source,
    confirmedAt: new Date(),
  };
  const [found] = await tx
    .select({ id: vendorPackages.id })
    .from(vendorPackages)
    .where(and(eq(vendorPackages.serviceId, serviceId), sql`lower(${vendorPackages.name}) = ${o.name.trim().toLowerCase()}`));
  if (found) {
    await tx.update(vendorPackages).set(values).where(eq(vendorPackages.id, found.id));
    await audit(tx, actor, "price_updated", "vendor_package", found.id, { sheet_id: o.sheetId, name: o.name, public_price_cents: o.publicCents });
  } else {
    // clock_timestamp, not now(): rows imported in one go keep the workbook's order when downloaded.
    const [created] = await tx.insert(vendorPackages).values({ ...values, serviceId, createdAt: sql`clock_timestamp()` }).returning({ id: vendorPackages.id });
    await audit(tx, actor, "price_added", "vendor_package", created.id, { sheet_id: o.sheetId, name: o.name, public_price_cents: o.publicCents });
  }
  // The pro's service lists everything their options cover.
  const specs = new Set(o.specialties);
  const [svc] = await tx.select({ specialties: vendorServices.specialties }).from(vendorServices).where(eq(vendorServices.id, serviceId));
  (svc?.specialties ?? []).forEach((x) => specs.add(x));
  await tx.update(vendorServices).set({ specialties: [...specs] }).where(eq(vendorServices.id, serviceId));
}

/** Apply a checked plan in one transaction: all of it or none of it. */
export async function applyImport(db: Database, plan: ImportPlan, actor: string, source: "import" | "ops" = "import"): Promise<{ pros: number; options: number }> {
  if (plan.problems.some((p) => p.row === 0)) throw new Error("fix the problems before importing");
  return db.transaction(async (tx) => {
    const ids = new Map<string, string>();
    const leads = new Map<string, number | null>();
    for (const p of [...plan.pros.add, ...plan.pros.update]) {
      ids.set(p.sheetId, await writePro(tx, p, actor));
      leads.set(p.sheetId, p.leadTimeDays);
    }
    for (const o of [...plan.options.add, ...plan.options.update]) {
      let vendorId = ids.get(o.sheetId);
      if (!vendorId) {
        const [v] = await tx.select({ id: vendors.id }).from(vendors).where(eq(vendors.sheetId, o.sheetId));
        if (!v) throw new Error(`no pro ${o.sheetId}`);
        vendorId = v.id;
      }
      await writeOption(tx, vendorId, o, leads.get(o.sheetId) ?? o.leadTimeDays, actor, source);
    }
    return { pros: plan.pros.add.length + plan.pros.update.length, options: plan.options.add.length + plan.options.update.length };
  });
}

/** Remove one price. Packages already shown keep their snapshot; new packages won't offer it. */
export async function removeOption(db: Database, pkgId: string, actor: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [p] = await tx.select({ name: vendorPackages.name }).from(vendorPackages).where(eq(vendorPackages.id, pkgId));
    if (!p) return;
    await tx.delete(vendorPackages).where(eq(vendorPackages.id, pkgId));
    await audit(tx, actor, "price_removed", "vendor_package", pkgId, { name: p.name });
  });
}

/** The next free Vendor ID (V01, V02, …) for a pro added by hand. */
export async function nextSheetId(db: Database): Promise<string> {
  const rows = await db.select({ id: vendors.sheetId }).from(vendors).where(sql`${vendors.sheetId} ~ '^V[0-9]+$'`);
  const n = Math.max(0, ...rows.map((r) => Number(r.id!.slice(1)))) + 1;
  return `V${String(n).padStart(2, "0")}`;
}

/** One pro with their prices, for the edit screen. */
export async function proDetail(db: Database, sheetId: string) {
  const all = await sheetRows(db, { includeSample: true });
  const pro = all.pros.find((p) => p.sheetId === sheetId);
  if (!pro) return null;
  const [v] = await db.select({ id: vendors.id, sample: vendors.sample, zelle: vendors.zelle }).from(vendors).where(eq(vendors.sheetId, sheetId));
  const pkgs = await db
    .select({ id: vendorPackages.id, name: vendorPackages.name, service: vendorServices.category })
    .from(vendorPackages)
    .innerJoin(vendorServices, eq(vendorServices.id, vendorPackages.serviceId))
    .where(eq(vendorServices.vendorId, v.id));
  const options = all.options
    .filter((o) => o.sheetId === sheetId)
    .map((o) => ({ ...o, pkgId: pkgs.find((k) => k.service === o.service && k.name.toLowerCase() === o.name.toLowerCase())?.id ?? "" }));
  return { pro, options, sample: v.sample, zelle: v.zelle, vendorId: v.id };
}
