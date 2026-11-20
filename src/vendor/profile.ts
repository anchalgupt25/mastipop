// A vendor's onboarding draft as one plain object, read from the vendor tables. Rules (P0, next step,
// pre-vetting) work on this snapshot so they can be unit-tested without a database.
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

export interface CategoryAnswers {
  cosmetic_grade?: boolean;
  borax_free?: boolean;
  rents_jumpers?: boolean;
  return_gift?: ReturnGiftAnswers;
}

export interface VendorProfile {
  id: string;
  state: string;
  version: number;
  /** Step 0: what parties they love doing, in their words. "" means they'd rather skip it. */
  story: string | null;
  /** Step 0b: what would make MastiPop worth it for them (MOTIVATIONS ids or their own words). */
  motivations: string[];
  categories: string[];
  /** Step 1: they tapped Continue on their kinds of work (Mia may pre-pick from their story). */
  categoriesConfirmed: boolean;
  /** Step 1b: per kind of work, what they've done before (SPECIALTIES ids or their own words). [] = not sure yet. */
  specialties: Record<string, string[]>;
  /** Kinds of work whose specialties they've tapped Continue (or Not sure yet) on. */
  specialtiesConfirmed: string[];
  sourceChoice: string | null;
  hasLink: boolean;
  contactName: string | null;
  businessName: string | null;
  displayName: string | null;
  legalName: string | null;
  city: string | null;
  homeZip: string | null;
  bio: string | null;
  phone: string | null;
  phoneVerified: boolean;
  email: string | null;
  emailVerified: boolean;
  serviceArea: { cities?: string[]; miles?: number } | null;
  travelFeeRule: { free_cities?: string[]; free_miles?: number; fee_outside_cents?: number; note?: string } | null;
  weekends: { sat: boolean; sun: boolean } | null;
  ageConfirmed: boolean;
  whatsappOptIn: boolean | null;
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
    story: null,
    motivations: [],
    categories: [],
    categoriesConfirmed: false,
    specialties: {},
    specialtiesConfirmed: [],
    sourceChoice: null,
    hasLink: false,
    contactName: null,
    businessName: null,
    displayName: null,
    legalName: null,
    city: null,
    homeZip: null,
    bio: null,
    phone: null,
    phoneVerified: false,
    email: null,
    emailVerified: false,
    serviceArea: null,
    travelFeeRule: null,
    weekends: null,
    ageConfirmed: false,
    whatsappOptIn: null,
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
    story: "I love doing kids' parties.",
    motivations: ["more_bookings"],
    categoriesConfirmed: true,
    specialties: {},
    specialtiesConfirmed: [...categories, "decor", "balloons", "slime_crafts", "face_painting", "photography", "cakes", "return_gifts", "rentals", "other_activity"],
  };
}

/** "Meena Rao" → "Meena R.": the display name suggested to hosts (business-rules §7). */
export function suggestDisplayName(contactName: string | null): string | null {
  const parts = (contactName ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts.at(-1)![0].toUpperCase()}.`;
}
