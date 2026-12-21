// A vendor's onboarding draft as one plain object, read from the vendor tables. Rules (P0, next step,
// pre-vetting) work on this snapshot so they can be unit-tested without a database.
import type { ActivityAgesMap } from "./activity-ages";
import type { KidsSeating } from "./kids-seating";
import type { PackageInput } from "./rate-card";

export type BakerPermit = "cfo_class_a" | "cfo_class_b" | "retail_permit" | "none";
export type DocumentKind = "cfo_class_a" | "cfo_class_b" | "retail_permit" | "insurance" | "other";

export interface PackageView extends PackageInput {
  id: string;
  /** Chip id of the service this package belongs to. */
  category: string;
  confirmed: boolean;
}

export interface PhotoView {
  id: string;
  sha256: string;
  /** What the photo shows ("balloon arch", "backdrop"), from the photo tagger. */
  setup?: string | null;
  /** Added after approval and not yet checked by the founder: clients don't see it yet. */
  needsCheck?: boolean;
}

export interface ReturnGiftAnswers {
  made_to_theme?: boolean;
  generic?: boolean;
  min_qty?: number;
  lead_days?: number;
  name_tags?: boolean;
  packed_per_kid?: boolean;
  delivers_to_venue?: boolean;
  delivery_fee_cents?: number;
}

export interface RentalDetails {
  delivery?: "included" | "fee" | "pickup_only";
  delivery_fee_cents?: number;
  setup?: "included" | "fee" | "drop_off";
  setup_fee_cents?: number;
  generator?: "included" | "fee" | "none";
  generator_fee_cents?: number;
  hours_included?: number | null;
  extra_hour_cents?: number;
  setup_timing?: "party_day" | "day_before_ok";
  pickup_timing?: "after_party" | "next_day";
  other_charges?: string;
}

export interface CategoryAnswers {
  cosmetic_grade?: boolean;
  borax_free?: boolean;
  rents_jumpers?: boolean;
  has_jumper_insurance?: boolean;
  rental_details?: RentalDetails;
  return_gift?: ReturnGiftAnswers;
  cake_delivery?: { delivers_to_venue?: boolean; same_city_fee_cents?: number; bay_area_fee_cents?: number };
}

export interface VendorProfile {
  id: string;
  state: string;
  version: number;
  /** Step 0 (a tap): how long they've been doing parties (EXPERIENCE id). */
  experience: string | null;
  /** Anything they've typed about their work, in their own words (optional; it starts their bio). */
  story: string | null;
  /** Step 0b: what would make MastiPop worth it for them (MOTIVATIONS ids or their own words). */
  motivations: string[];
  categories: string[];
  /** Step 1: they tapped Continue on their kinds of work (Mia may pre-pick from their story). */
  categoriesConfirmed: boolean;
  /** Step 1b: per area of expertise, what they've done before (SPECIALTIES ids or their own words). [] = not sure yet. */
  specialties: Record<string, string[]>;
  /** Kinds of work whose specialties they've tapped Continue (or Not sure yet) on. */
  specialtiesConfirmed: string[];
  /** Step 1b: per area, things they haven't done yet but would love to try. */
  wantToTry: Record<string, string[]>;
  /** Step 1d: per activity they run, the youngest safe age and best range; null = skipped for now. */
  activityAges: ActivityAgesMap;
  /** Step 1t: can they bring kids' tables and chairs, and does it cost more. null = not asked yet. */
  kidsSeating: KidsSeating | null;
  /** Step 1c: kinds of events they've done (EVENT_TYPES ids or their words). null = not asked yet. */
  eventsDone: string[] | null;
  sourceChoice: string | null;
  hasLink: boolean;
  /** Instagram, Facebook or website links they shared, and whether the founder confirmed each is theirs. */
  links: { kind: string; url: string; ownerChecked: boolean }[];
  /** Step 2: they said they have no Instagram or Facebook page for their work. */
  noSocial: boolean;
  /** Step 2w: they said they have no website. */
  noWebsite: boolean;
  /** Step 2r: their rate card was uploaded, is on their website, or we'll make one together. */
  ratecard: "uploaded" | "on_website" | "together" | null;
  contactName: string | null;
  businessName: string | null;
  displayName: string | null;
  legalName: string | null;
  /** Payout Zelle (phone in E.164 or email). Only the founder sees it. */
  zelle: string | null;
  city: string | null;
  homeZip: string | null;
  studioAddress: string | null;
  bio: string | null;
  phone: string | null;
  phoneVerified: boolean;
  email: string | null;
  emailVerified: boolean;
  /** Step 0e: the email they gave early, before any code. Unconfirmed; founder-only. */
  contactEmail: string | null;
  serviceArea: { cities?: string[]; miles?: number } | null;
  travelFeeRule: { free_cities?: string[]; free_miles?: number; fee_outside_cents?: number; note?: string } | null;
  weekends: { sat: boolean; sun: boolean } | null;
  ageConfirmed: boolean;
  whatsappOptIn: boolean | null;
  /** Job alerts and messages: by text or WhatsApp (asked at step 8c). */
  contactChannel: "sms" | "whatsapp" | null;
  termsAccepted: boolean;
  bakerPermit: BakerPermit | null;
  documents: { kind: DocumentKind }[];
  categoryAnswers: CategoryAnswers;
  flags: Record<string, boolean | string>;
  packages: PackageView[];
  photos: PhotoView[];
  waitlisted: boolean;
  submitted: boolean;
}

export function emptyProfile(id: string): VendorProfile {
  return {
    id,
    state: "STARTED",
    version: 0,
    experience: null,
    story: null,
    motivations: [],
    categories: [],
    categoriesConfirmed: false,
    specialties: {},
    specialtiesConfirmed: [],
    wantToTry: {},
    activityAges: {},
    kidsSeating: null,
    eventsDone: null,
    sourceChoice: null,
    hasLink: false,
    links: [],
    noSocial: false,
    noWebsite: false,
    ratecard: null,
    contactName: null,
    businessName: null,
    displayName: null,
    legalName: null,
    zelle: null,
    city: null,
    homeZip: null,
    studioAddress: null,
    bio: null,
    phone: null,
    phoneVerified: false,
    email: null,
    emailVerified: false,
    contactEmail: null,
    serviceArea: null,
    travelFeeRule: null,
    weekends: null,
    ageConfirmed: false,
    whatsappOptIn: null,
    contactChannel: null,
    termsAccepted: false,
    bakerPermit: null,
    documents: [],
    categoryAnswers: {},
    flags: {},
    packages: [],
    photos: [],
    waitlisted: false,
    submitted: false,
  };
}

/** For tests and evals: the opening (story, motivation, kinds of work, specialties) already answered. */
export function openingAnswered(categories: string[] = []): Partial<VendorProfile> {
  return {
    experience: "3_10",
    contactEmail: "pro@example.com",
    story: "I love doing kids' parties.",
    motivations: ["more_bookings"],
    categoriesConfirmed: true,
    specialties: {},
    specialtiesConfirmed: [...categories, "decor", "activities", "photography", "cakes", "return_gifts", "rentals"],
    kidsSeating: { brings: false, costsMore: null },
    eventsDone: ["kids_birthdays"],
  };
}

/** "Meena Rao" → "Meena R.": the display name suggested to hosts (business-rules §7). */
export function suggestDisplayName(contactName: string | null): string | null {
  const parts = (contactName ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts.at(-1)![0].toUpperCase()}.`;
}
