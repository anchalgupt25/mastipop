// Flow 10 step 6h (principal model): the rough estimate for one photo-based area, worked out from the
// eligible pros' prices for this party. The family sees only the estimate and the middle price.
import { eq } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings } from "@/db/schema";
import type { Brief, PhotoArea } from "@/intake/fields";
import { candidatesFor } from "@/package/build";
import { busyVendorIds, loadOffers } from "@/package/store";
import { designEstimate, type DesignEstimate } from "@/quotes/estimate";
import { localDate, type Clock } from "@/time";

export async function estimateFor(deps: { db: Database; clock: Clock; config: Config; includeSample?: boolean }, bookingId: string, area: PhotoArea, briefOverride?: Brief): Promise<DesignEstimate | null> {
  const [b] = await deps.db.select({ brief: bookings.brief, timeOfDay: bookings.timeOfDay }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return null;
  const brief = briefOverride ?? (b.brief as Brief);
  const offers = await loadOffers(deps.db, { includeSample: deps.includeSample ?? process.env.VERCEL_ENV !== "production" });
  const ctx = { today: localDate(deps.clock.now(), deps.config), config: deps.config, busyVendorIds: await busyVendorIds(deps.db, { date: brief.date, timeOfDay: b.timeOfDay, bookingId }) };
  const eligible = candidatesFor(area, offers, brief, ctx)
    .filter((c) => c.eligible)
    .map((c) => c.option);
  return designEstimate(eligible, deps.config.pricing.estimate_round_cents);
}
