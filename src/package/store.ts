// Reading pros' price rows for the builder, and saving each version of a host's package.
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Database } from "@/db";
import { packageSnapshots, vendorPackages, vendorServices, vendors } from "@/db/schema";
import type { BakerPermit } from "@/money";
import type { BuiltPackage, Offer } from "./build";

/** Pros who can be booked: approved or active, with confirmed prices. */
const BOOKABLE = ["APPROVED", "ACTIVE"];

export async function loadOffers(db: Database, opts: { includeSample: boolean }): Promise<Offer[]> {
  const rows = await db
    .select({ v: vendors, s: vendorServices, p: vendorPackages })
    .from(vendorPackages)
    .innerJoin(vendorServices, eq(vendorServices.id, vendorPackages.serviceId))
    .innerJoin(vendors, eq(vendors.id, vendorServices.vendorId))
    .where(and(inArray(vendors.onboardingState, BOOKABLE), isNull(vendors.removedAt), isNotNull(vendorPackages.confirmedAt), ...(opts.includeSample ? [] : [eq(vendors.sample, false)])));
  return rows.map(({ v, s, p }) => ({
    vendorId: v.id,
    displayName: v.displayName ?? v.businessName ?? "A MastiPop Pro",
    sample: v.sample,
    bakerPermit: (v.bakerPermit as BakerPermit | null) ?? null,
    foundingUntil: v.foundingUntil ?? null,
    city: v.city ?? null,
    cities: v.serviceArea?.cities ?? [],
    areaMiles: v.serviceArea?.miles ?? null,
    travelFeeRule: v.travelFeeRule ?? null,
    service: s.category,
    // What this option is (from the rate card) wins over the pro's general specialties.
    specialties: p.specialties.length ? p.specialties : (s.specialties ?? []),
    maxKids: s.maxKids,
    leadTimeDays: s.leadTimeDays,
    pkg: {
      id: p.id,
      name: p.name,
      includes: p.includes,
      priceRule: p.priceRule,
      baseCents: p.baseCents,
      capKids: p.capKids,
      extraPerKidCents: p.extraPerKidCents,
      rateCents: p.rateCents,
      minHours: p.minHours,
      publicPriceCents: p.publicPriceCents,
      leadTimeDays: p.leadTimeDays,
    },
  }));
}

export interface Snapshot extends BuiltPackage {
  version: number;
  createdAt: Date;
}

export async function latestSnapshot(db: Database, bookingId: string): Promise<Snapshot | null> {
  const [row] = await db.select().from(packageSnapshots).where(eq(packageSnapshots.bookingId, bookingId)).orderBy(desc(packageSnapshots.version)).limit(1);
  if (!row) return null;
  return {
    status: "ok",
    version: row.version,
    createdAt: row.createdAt,
    lines: row.lines as BuiltPackage["lines"],
    options: row.alternatives as BuiltPackage["options"],
    leftOut: row.leftOut as BuiltPackage["leftOut"],
    totalCents: row.totalCents,
    feeCents: row.feeCents,
    paidDirectCents: row.paidDirectCents,
    collectedCents: row.collectedByMastipopCents,
    budgetCents: row.budgetCents,
    budgetFirm: row.budgetFirm,
    overBudgetCents: row.budgetCents ? Math.max(0, row.totalCents - row.budgetCents) : 0,
  };
}

/** Save a new version. The unique (booking, version) key rejects a stale write. */
export async function saveSnapshot(db: Database, bookingId: string, p: BuiltPackage, version: number): Promise<void> {
  await db.insert(packageSnapshots).values({
    bookingId,
    version,
    lines: p.lines,
    alternatives: p.options,
    leftOut: p.leftOut,
    totalCents: p.totalCents,
    collectedByMastipopCents: p.collectedCents,
    paidDirectCents: p.paidDirectCents,
    feeCents: p.feeCents,
    budgetCents: p.budgetCents,
    budgetFirm: p.budgetFirm,
  });
}
