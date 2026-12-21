// The vendor profile fields and the checks every value passes before it's saved.
// Mia only proposes values (save_vendor_field); code accepts or rejects them with a reason she can say.
// Taps (codes, the 18+ tick, the WhatsApp OK, I agree, Submit) are never fields Mia can set (hard rule 3).
import { z } from "zod";
import { VENDOR_CATEGORY_IDS } from "./categories";

const shortText = (max: number, msg = "Please type a short answer.") => z.string({ error: msg }).trim().min(1, msg).max(max, `Please keep it under ${max} characters.`);
const cents = z.number({ error: "Please give the amount in whole cents." }).int("Please give the amount in whole cents.").min(0).max(1_000_000);

export const vendorFieldSchemas = {
  experience: z.enum(["starting", "1_3", "3_10", "10_plus"], { error: "Pick the one closest to how long you've been doing parties." }),
  story: z.string().trim().max(800, "Please keep it under 800 characters."),
  motivations: z.array(shortText(80)).min(1, "Pick anything that matters to you.").max(10),
  categories: z.array(z.enum(VENDOR_CATEGORY_IDS)).min(1, "Please pick at least one.").max(8),
  /** Step 1c: kinds of events they've done (EVENT_TYPES ids, or their own words). [] = none of these yet. */
  events_done: z.array(shortText(80)).max(15),
  /** One kind of work at a time: what they've done before (SPECIALTIES ids, or their own words). */
  specialties: z.object({ category: z.enum(VENDOR_CATEGORY_IDS), items: z.array(shortText(60)).max(15) }).strict(),
  /** Step 0e: their email, early and unconfirmed (a code confirms it at step 3e). */
  contact_email: z
    .string({ error: "What's your email?" })
    .trim()
    .toLowerCase()
    .max(200, "Please check your email address.")
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "That doesn't look like an email address. Please check it."),
  contact_name: shortText(80, "What's your name?"),
  business_name: z.string().trim().max(120).nullable(),
  display_name: shortText(40, "What name should clients see?"),
  legal_name: shortText(120, "What's your full legal name?"),
  city: shortText(60, "Which city do you work from?"),
  /** Makeup and hair pros: where clients come to them. Shared with a client only after booking. */
  studio_address: shortText(300, "What's the address where clients come to you?"),
  home_zip: z.string().trim().regex(/^\d{5}$/, "Please share a 5-digit ZIP."),
  bio: z.string().trim().max(400, "Please keep it under 400 characters."),
  service_area: z
    .object({
      cities: z.array(shortText(60)).max(20).optional(),
      miles: z.number().int().min(1).max(100).optional(),
    })
    .strict()
    .refine((a) => (a.cities?.length ?? 0) > 0 || a.miles !== undefined, "Pick the cities you cover, or how many miles you'll travel."),
  travel_fee_rule: z
    .object({
      free_cities: z.array(shortText(60)).max(20).optional(),
      free_miles: z.number().int().min(0).max(100).optional(),
      fee_outside_cents: cents.optional(),
      note: z.string().trim().max(200).optional(),
    })
    .strict(),
  weekends: z.object({ sat: z.boolean(), sun: z.boolean() }).strict(),
  baker_permit: z.enum(["cfo_class_a", "cfo_class_b", "retail_permit", "none"]),
  cosmetic_grade: z.boolean(),
  borax_free: z.boolean(),
  rents_jumpers: z.boolean(),
  /** Rentals pros who rent jumpers: do they carry liability insurance? Never required (founder 2026-12-20); some venues ask. */
  has_jumper_insurance: z.boolean(),
  return_gift: z
    .object({
      made_to_theme: z.boolean().optional(),
      generic: z.boolean().optional(),
      min_qty: z.number().int().min(1, "What's the smallest order you take?").max(500),
      lead_days: z.number().int().min(0).max(90),
      name_tags: z.boolean().optional(),
      packed_per_kid: z.boolean().optional(),
      delivers_to_venue: z.boolean(),
      delivery_fee_cents: cents.optional(),
    })
    .strict(),
  /** Bakers (step 8b): delivery to the party venue, and its fee in their own city and elsewhere in the Bay Area. */
  cake_delivery: z
    .object({
      delivers_to_venue: z.boolean(),
      same_city_fee_cents: cents.optional(),
      bay_area_fee_cents: cents.optional(),
    })
    .strict()
    .refine(
      (d) => !d.delivers_to_venue || (d.same_city_fee_cents !== undefined && d.bay_area_fee_cents !== undefined),
      "What do you charge to deliver in your city, and elsewhere in the Bay Area? Put 0 if it's free.",
    ),
  /** Rentals (step 8b): extra charges, how long a rental covers, and when they set up and pick up. */
  rental_details: z
    .object({
      delivery: z.enum(["included", "fee", "pickup_only"]),
      delivery_fee_cents: cents.optional(),
      setup: z.enum(["included", "fee", "drop_off"]),
      setup_fee_cents: cents.optional(),
      generator: z.enum(["included", "fee", "none"]),
      generator_fee_cents: cents.optional(),
      /** Hours a rental covers; null = the whole day. */
      hours_included: z.number().int().min(1, "How many hours does a rental cover?").max(24, "How many hours does a rental cover?").nullable(),
      extra_hour_cents: cents.optional(),
      setup_timing: z.enum(["party_day", "day_before_ok"]),
      pickup_timing: z.enum(["after_party", "next_day"]),
      other_charges: z.string().trim().max(300).optional(),
    })
    .strict()
    .refine((d) => d.delivery !== "fee" || d.delivery_fee_cents !== undefined, "What do you charge for delivery?")
    .refine((d) => d.setup !== "fee" || d.setup_fee_cents !== undefined, "What do you charge for setup?")
    .refine((d) => d.generator !== "fee" || d.generator_fee_cents !== undefined, "What do you charge for a generator?"),
} as const;

export type VendorField = keyof typeof vendorFieldSchemas;
export const VENDOR_FIELDS = Object.keys(vendorFieldSchemas) as VendorField[];

/** Fields that live in vendors.category_answers rather than their own column. */
export const CATEGORY_ANSWER_FIELDS = new Set<VendorField>(["cosmetic_grade", "borax_free", "rents_jumpers", "has_jumper_insurance", "return_gift", "cake_delivery", "rental_details"]);

export function checkVendorField(field: string, value: unknown): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (!(VENDOR_FIELDS as string[]).includes(field)) return { ok: false, reason: `I can't save "${field}".` };
  const r = vendorFieldSchemas[field as VendorField].safeParse(value);
  return r.success ? { ok: true, value: r.data } : { ok: false, reason: r.error.issues[0].message };
}
