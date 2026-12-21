// Flow 10 part 4 (principal model): up to 6 past work photos for each pro in the family's package,
// shown without a name, handle or watermark text (hard rule 5). Only photos the founder has cleared:
// confirmed as the pro's own work, not removed, not waiting for a check.
import { and, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { Database } from "@/db";
import { portfolioItems, vendorServices } from "@/db/schema";
import type { Category } from "@/intake/fields";
import { AREA_TO_SERVICE } from "@/package/areas";
import { latestSnapshot } from "@/package/store";

export const PAST_WORK_MAX = 6;

const cleared = and(isNull(portfolioItems.removedAt), isNull(portfolioItems.needsCheckAt), isNotNull(portfolioItems.confirmedOwnWorkAt));

/** Photo ids for one pro in one category (photos not tied to a service count for every category). */
export async function pastWorkIds(db: Database, vendorId: string, area: Category): Promise<string[]> {
  const rows = await db
    .select({ id: portfolioItems.id })
    .from(portfolioItems)
    .leftJoin(vendorServices, eq(vendorServices.id, portfolioItems.serviceId))
    .where(and(eq(portfolioItems.vendorId, vendorId), cleared, or(isNull(portfolioItems.serviceId), eq(vendorServices.category, AREA_TO_SERVICE[area]))))
    .orderBy(desc(portfolioItems.qualityScore), desc(portfolioItems.createdAt))
    .limit(PAST_WORK_MAX);
  return rows.map((r) => r.id);
}

/** The photo, only when it's one of the photos shown for a pro in this booking's current package. */
export async function pastWorkForBooking(db: Database, bookingId: string, itemId: string): Promise<{ path: string; type: string } | null> {
  const snap = await latestSnapshot(db, bookingId);
  if (!snap) return null;
  for (const l of snap.lines) {
    if (l.sample) continue;
    if ((await pastWorkIds(db, l.vendorId, l.area)).includes(itemId)) {
      const [item] = await db
        .select({ path: portfolioItems.storagePath, type: portfolioItems.contentType })
        .from(portfolioItems)
        .where(and(inArray(portfolioItems.id, [itemId]), cleared));
      return item ?? null;
    }
  }
  return null;
}
