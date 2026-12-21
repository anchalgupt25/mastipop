// Vendor P0 (business-rules §7): what must be in place before Submit, in the order Mia asks for it.
// Which items count comes from config.vendor_p0; the checks and plain-word labels live here.
import type { Config } from "@/config";
import { categoryOf, doesWork } from "./categories";
import type { PhotoView, VendorProfile } from "./profile";

/** Bounce houses ticked at step 1b answer the jumper question; otherwise it's asked (step 8b). */
export function rentsJumpers(p: VendorProfile): boolean | undefined {
  const spec = p.specialties.rentals;
  if (spec?.includes("bounce_houses")) return true;
  if (spec?.length) return false;
  return typeof p.categoryAnswers.rents_jumpers === "boolean" ? p.categoryAnswers.rents_jumpers : undefined;
}


export type MissingItem =
  | "home_zip"
  | "phone_verified"
  | "display_name"
  | "work_proof"
  | "one_priced_service"
  | "service_area"
  | "legal_name"
  | "email_verified"
  | "age_confirmed"
  | "job_alerts"
  | "baker_permit"
  | "cake_delivery"
  | "return_gift_details"
  | "cosmetic_grade"
  | "borax_free"
  | "rental_details"
  | "jumper_insurance"
  | "terms_accepted";

export const MISSING_LABELS: Record<MissingItem, string> = {
  home_zip: "your home ZIP",
  phone_verified: "your mobile number",
  display_name: "the name clients see",
  work_proof: "a few photos of your work",
  one_priced_service: "at least one package with a price",
  service_area: "where you travel for parties",
  legal_name: "your full legal name (kept private)",
  email_verified: "a code to confirm your email",
  age_confirmed: "a tick to confirm you're 18 or older",
  job_alerts: "how you'd like job alerts: text or WhatsApp",
  baker_permit: "your baker permit",
  cake_delivery: "whether you deliver cakes to the venue",
  return_gift_details: "your minimum order, lead time and delivery",
  cosmetic_grade: "whether your paints are cosmetic-grade",
  borax_free: "whether your slime is borax-free",
  rental_details: "your rental details: delivery, setup and hours",
  jumper_insurance: "whether you have liability insurance for jumpers",
  terms_accepted: "your OK to the partner terms",
};

const has = (p: VendorProfile, chip: string) => p.categories.includes(chip);
const isBaker = (p: VendorProfile) => p.categories.some((c) => categoryOf(c).category === "cake");

/** Enough photos, and not all of the same setup (identical files count once). */
export function photosShowRange(photos: PhotoView[], cfg: Config): boolean {
  const unique = [...new Map(photos.map((ph) => [ph.sha256, ph])).values()];
  if (unique.length < cfg.vendor_p0.min_work_photos_alpha) return false;
  const setups = new Set(unique.map((ph) => (ph.setup ?? `file:${ph.sha256}`).trim().toLowerCase()));
  return setups.size >= cfg.vendor_onboarding.photos_min_distinct_setups;
}

export function permitDone(p: VendorProfile): boolean {
  if (!p.bakerPermit) return false;
  return p.bakerPermit === "none" || p.documents.some((d) => d.kind === p.bakerPermit);
}

/** A baker said whether they deliver to the venue (and, if so, their two fees). */
export function cakeDeliveryDone(p: VendorProfile): boolean {
  const d = p.categoryAnswers.cake_delivery;
  if (!d || typeof d.delivers_to_venue !== "boolean") return false;
  return !d.delivers_to_venue || (typeof d.same_city_fee_cents === "number" && typeof d.bay_area_fee_cents === "number");
}

/** A rentals pro said how delivery, setup, a generator and hours work (fees where they charge). */
export function rentalDetailsDone(p: VendorProfile): boolean {
  const d = p.categoryAnswers.rental_details;
  if (!d || !d.delivery || !d.setup || !d.generator || !d.setup_timing || !d.pickup_timing || d.hours_included === undefined) return false;
  const fee = (choice: string, c: number | undefined) => choice !== "fee" || typeof c === "number";
  return fee(d.delivery, d.delivery_fee_cents) && fee(d.setup, d.setup_fee_cents) && fee(d.generator, d.generator_fee_cents);
}

export function returnGiftDone(p: VendorProfile): boolean {
  const rg = p.categoryAnswers.return_gift;
  return !!rg && typeof rg.min_qty === "number" && typeof rg.lead_days === "number" && typeof rg.delivers_to_venue === "boolean";
}

const CHECKS: Record<MissingItem, (p: VendorProfile, cfg: Config) => boolean> = {
  home_zip: (p) => !!p.homeZip,
  // With sign-up texts off (pilot), a saved number is enough; the founder confirms it by a call.
  phone_verified: (p, cfg) => p.phoneVerified || (!cfg.vendor_onboarding.phone_code_at_signup && !!p.phone),
  display_name: (p) => !!p.displayName?.trim(),
  work_proof: (p, cfg) => p.hasLink || photosShowRange(p.photos, cfg),
  one_priced_service: (p) => p.packages.some((k) => k.confirmed),
  service_area: (p) => !!(p.serviceArea?.cities?.length || p.serviceArea?.miles),
  legal_name: (p) => !!p.legalName?.trim(),
  email_verified: (p) => p.emailVerified,
  age_confirmed: (p) => p.ageConfirmed,
  job_alerts: (p) => p.contactChannel !== null,
  baker_permit: (p) => !isBaker(p) || permitDone(p),
  cake_delivery: (p) => !isBaker(p) || cakeDeliveryDone(p),
  return_gift_details: (p) => !has(p, "return_gifts") || returnGiftDone(p),
  cosmetic_grade: (p) => !doesWork(p, "activities", "face_painting") || typeof p.categoryAnswers.cosmetic_grade === "boolean",
  borax_free: (p) => !doesWork(p, "activities", "slime") || typeof p.categoryAnswers.borax_free === "boolean",
  rental_details: (p) => !has(p, "rentals") || rentalDetailsDone(p),
  // Asked, never required (founder 2026-12-20): a certificate is optional, and "no" is a fine answer.
  jumper_insurance: (p) => {
    if (!has(p, "rentals")) return true;
    const jumpers = rentsJumpers(p);
    return jumpers === false || (jumpers === true && typeof p.categoryAnswers.has_jumper_insurance === "boolean");
  },
  terms_accepted: (p) => p.termsAccepted,
};

/** The order Mia asks in (flow 05). */
const ORDER: MissingItem[] = [
  "home_zip",
  "phone_verified",
  "display_name",
  "work_proof",
  "one_priced_service",
  "service_area",
  "legal_name",
  "email_verified",
  "age_confirmed",
  "job_alerts",
  "baker_permit",
  "cake_delivery",
  "return_gift_details",
  "cosmetic_grade",
  "borax_free",
  "rental_details",
  "jumper_insurance",
  "terms_accepted",
];

/** Category asks flow 05 puts before Submit, on top of config's P0 list. */
const CATEGORY_ASKS: MissingItem[] = ["cake_delivery", "return_gift_details", "cosmetic_grade", "borax_free", "rental_details", "jumper_insurance"];

function required(cfg: Config): Set<MissingItem> {
  return new Set([...(cfg.vendor_p0.requires as MissingItem[]), ...(cfg.vendor_p0.requires_for_bakers as MissingItem[]), ...CATEGORY_ASKS]);
}

/** Everything still missing for Submit, in asking order. Empty means Submit is on. */
export function missingBeforeSubmit(p: VendorProfile, cfg: Config): MissingItem[] {
  const req = required(cfg);
  return ORDER.filter((item) => req.has(item) && !CHECKS[item](p, cfg));
}

/** What must be in place before "I agree" can be tapped (the PROFILE_DRAFT → TERMS_ACCEPTED guard). */
export function missingBeforeTerms(p: VendorProfile, cfg: Config): MissingItem[] {
  return missingBeforeSubmit(p, cfg).filter((i) => i !== "terms_accepted");
}

/** The single next missing item, in words, for Mia and the Submit hint. */
export function nextMissingLabel(p: VendorProfile, cfg: Config): string | null {
  const first = missingBeforeSubmit(p, cfg)[0];
  return first ? MISSING_LABELS[first] : null;
}
