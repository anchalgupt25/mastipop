// Kids' tables and chairs (flow 05 step 1t, founder 2026-12-11): asked once for the activities area.
// If the pro can bring seating when the venue has none and it costs more, every activity price keeps both:
// its price with the venue's seating, and `seating_extra_cents` when the pro brings it. Code checks the
// money; Mia only reads it back. The host line is exactly the pro's quote either way (hard rules 2, 11).
import type { PackageView, VendorProfile } from "./profile";

export interface KidsSeating {
  brings: boolean;
  /** Only after a Yes: null until they answer Same price or Costs more. */
  costsMore: boolean | null;
}

/** Stored in vendor_services.venue_needs on the activities service. */
export interface VenueNeeds {
  kids_seating?: "pro_brings" | "venue_provides";
  seating_costs_more?: boolean;
}

export const SEATING_AREA = "activities";

export function toVenueNeeds(s: KidsSeating): VenueNeeds {
  return s.brings ? { kids_seating: "pro_brings", ...(s.costsMore === null ? {} : { seating_costs_more: s.costsMore }) } : { kids_seating: "venue_provides" };
}

export function fromVenueNeeds(n: VenueNeeds | null | undefined): KidsSeating | null {
  if (!n?.kids_seating) return null;
  return n.kids_seating === "pro_brings" ? { brings: true, costsMore: n.seating_costs_more ?? null } : { brings: false, costsMore: null };
}

/** An activity price must carry the seating extra: they bring seating and said it costs more. */
export function seatingNeedsExtra(p: Pick<VendorProfile, "categories" | "kidsSeating">, area: string): boolean {
  return area === SEATING_AREA && p.categories.includes(SEATING_AREA) && p.kidsSeating?.brings === true && p.kidsSeating.costsMore === true;
}

export function seatingExtraMissing(p: Pick<VendorProfile, "categories" | "kidsSeating" | "packages">): PackageView[] {
  return p.packages.filter((k) => seatingNeedsExtra(p, k.category) && !k.seatingExtraCents);
}

const MSG = "Please give the extra for kids' tables and chairs as a whole number of cents above zero.";
export function checkSeatingExtra(v: unknown): { ok: true; value: number } | { ok: false; reason: string } {
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 10_000_000 ? { ok: true, value: v } : { ok: false, reason: MSG };
}

export const SEATING_EXTRA_NEEDED = "How much more is it when you bring kids' tables and chairs? Add that, then confirm.";

export function describeSeating(s: KidsSeating | null): string {
  if (!s) return "Not asked yet";
  if (!s.brings) return "Can't bring kids' tables and chairs: the venue needs them";
  if (s.costsMore === null) return "Can bring kids' tables and chairs (price not said yet)";
  return s.costsMore ? "Can bring kids' tables and chairs, for an extra price" : "Can bring kids' tables and chairs, same price";
}
