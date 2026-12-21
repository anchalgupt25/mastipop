// Approved pros by category (flow 09, Pros and prices, decisions 2026-12-21): every pro the founder
// approved, from the app sign-up or added in /ops, one row per category they serve, with the
// founder's level and tags. Founder-only; nothing here is shown to hosts or pros.
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { transitions, vendorPackages, vendorServices, vendors } from "@/db/schema";
import type { ApprovedProRow } from "./approved-pros-view";

export type { ApprovedProRow } from "./approved-pros-view";

export const APPROVED_STATES = ["APPROVED", "ACTIVE"] as const;

/** Approved and active pros, not removed or test data; sample pros only when asked (local demos). */
export async function listApprovedPros(db: Database, opts: { includeSample?: boolean } = {}): Promise<ApprovedProRow[]> {
  const rows = await db
    .select({
      vendorId: vendors.id,
      serviceId: vendorServices.id,
      category: vendorServices.category,
      name: sql<string>`coalesce(nullif(${vendors.businessName}, ''), nullif(${vendors.displayName}, ''), nullif(${vendors.contactName}, ''), 'Unnamed pro')`,
      contactName: vendors.contactName,
      email: sql<string | null>`coalesce(${vendors.email}, ${vendors.contactEmail})`,
      city: vendors.city,
      area: vendors.serviceArea,
      level: vendorServices.level,
      tags: vendorServices.tags,
      sheetId: vendors.sheetId,
      sample: vendors.sample,
      prices: sql<number>`(select count(*)::int from ${vendorPackages} p where p.service_id = ${vendorServices.id})`,
    })
    .from(vendorServices)
    .innerJoin(vendors, eq(vendors.id, vendorServices.vendorId))
    .where(
      and(
        inArray(vendors.onboardingState, [...APPROVED_STATES]),
        isNull(vendors.removedAt),
        eq(vendors.testData, false),
        ...(opts.includeSample ? [] : [eq(vendors.sample, false)]),
      ),
    )
    .orderBy(asc(vendors.businessName), asc(vendors.id));
  if (!rows.length) return [];

  // When the founder approved them: the latest move to APPROVED in the state log.
  const ids = [...new Set(rows.map((r) => r.vendorId))];
  const approvals = await db
    .select({ id: transitions.entityId, at: sql<Date>`max(${transitions.at})` })
    .from(transitions)
    .where(and(eq(transitions.entity, "vendor"), eq(transitions.toState, "APPROVED"), inArray(transitions.entityId, ids)))
    .groupBy(transitions.entityId);
  const approvedAt = new Map(approvals.map((a) => [a.id, a.at ? new Date(a.at) : null]));

  return rows.map((r) => ({
    vendorId: r.vendorId,
    serviceId: r.serviceId,
    category: r.category,
    name: r.name,
    contactName: r.contactName,
    email: r.email,
    areas: areaWords(r.city, r.area),
    level: r.level,
    tags: r.tags ?? [],
    prices: r.prices,
    joined: r.sheetId ? "ops" : "app",
    sheetId: r.sheetId,
    approvedAt: approvedAt.get(r.vendorId) ?? null,
    sample: r.sample,
  }));
}

function areaWords(city: string | null, area: { cities?: string[]; miles?: number; note?: string } | null): string {
  if (area?.cities?.length) return area.cities.join(", ");
  if (area?.miles) return `${area.miles} miles${city ? ` from ${city}` : ""}`;
  return area?.note ?? city ?? "";
}
