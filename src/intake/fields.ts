// The host brief (flow 02) and the checks save_answer runs on every value.
// The booking record is the truth; Mia only proposes values, code accepts or rejects them.
import { z } from "zod";
import type { Config } from "@/config";
import { shiftDate } from "@/time";

/** The six areas the host rates at step 6 (priorities). */
export const PRIORITY_AREAS = ["decor", "cake", "activities", "photography", "return_gifts", "rentals"] as const;
/** Every package area: the six, plus makeup and hair (asked at step 6d, done at the pro's place). */
export const CATEGORIES = [...PRIORITY_AREAS, "makeup", "hair"] as const;
export type Category = (typeof CATEGORIES)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Please pick a date.");
const yearMonth = z.string().regex(/^\d{4}-\d{2}$/);
const shortText = (max = 200) => z.string().trim().min(1).max(max);

/** "sorted" = the family already has it arranged (flow 10 step 6), so MastiPop leaves it out. */
const wish = z.enum(["must_have", "nice_to_have", "dont_want", "dont_care", "sorted"]);

/** Photo-based areas: the family can add their own pictures, and pros quote on them (flow 10). */
export const PHOTO_AREAS = ["decor", "cake"] as const;
export type PhotoArea = (typeof PHOTO_AREAS)[number];
export const TOP_PRIORITIES = ["price", "quality", "likeness", "wow"] as const;

const inspiration = z
  .object({
    photos: z
      .array(z.object({ id: z.string().uuid(), note: shortText(200).optional() }).strict())
      .max(6, "Up to 6 pictures, please."),
    fidelity: z.enum(["exact", "close", "open"]).optional(),
  })
  .strict()
  .refine((v) => v.photos.length === 0 || v.fidelity !== undefined, "Just as it is, or are small changes OK?");

/**
 * Flow 10 step 6h (principal model): the rough estimate and what the family agreed to. "none" when no
 * pro could be priced yet. Numbers are checked against code's own estimate when saved.
 */
const estimate = z.union([
  z.object({ answer: z.literal("none") }).strict(),
  z
    .object({
      answer: z.enum(["ok", "high"]),
      estimate_cents: z.number().int().positive(),
      middle_cents: z.number().int().positive(),
      agreed_cents: z.number().int().min(2500, "Please pick a number of at least $25.").max(5_000_000),
    })
    .strict(),
]);

export const fieldSchemas = {
  venue_status: z.enum(["booked", "tentative", "pending"]),
  venue: z
    .object({
      address: shortText(300),
      indoor_outdoor: z.enum(["indoor", "outdoor", "both"]).optional(),
      outside_vendors_ok: z.boolean().optional(),
      power: z.boolean().optional(),
      parking: shortText(200).optional(),
    })
    .strict(),
  zip: z.string().trim().regex(/^\d{5}$/, "Please share a 5-digit ZIP."),
  occasion: z.enum(["birthday", "baby_shower", "other"]),
  date: isoDate,
  flexible_range: shortText(100),
  time_of_day: z.enum(["morning", "afternoon", "evening"]),
  venue_prefs: z
    .object({
      indoor_outdoor: z.enum(["indoor", "outdoor", "either"]).optional(),
      venue_budget_cents: z.number().int().positive().optional(),
    })
    .strict(),
  venue_pick: z.object({ name: shortText(200), source_url: z.string().url() }).strict(),
  child: z
    .object({
      names: z.array(shortText(60)).min(1).max(2),
      age_turning: z.number().int().min(1).max(17).optional(),
      due_month: yearMonth.optional(),
      gender: z.enum(["boy", "girl"]).nullable().optional(),
    })
    .strict(),
  kids: z.number().int().min(0).max(100),
  adults: z.number().int().min(0).max(300),
  wants_theme_ideas: z.boolean(),
  theme: shortText(80),
  theme_source: z.enum(["host", "suggested"]),
  loves: z.array(shortText(60)).max(10),
  ideas: z.object({ text: shortText(500), source: z.enum(["host", "mia"]) }).strict(),
  priorities: z
    .partialRecord(
      z.enum(PRIORITY_AREAS),
      z.object({ wish, rating: z.number().int().min(1).max(5).optional() }).strict(),
    )
    .refine((p) => Object.keys(p).length > 0, "Please set at least one priority."),
  return_gifts: z
    .object({ style: z.enum(["theme", "generic", "host_buys"]), per_gift_budget_cents: z.number().int().positive().optional() })
    .strict(),
  cake: z
    .object({
      style: z.enum(["theme", "simple", "cupcakes", "own"]),
      flavours: z.array(z.enum(["chocolate", "vanilla", "fruit", "other"])).max(4).optional(),
      flavour_note: shortText(100).optional(),
      diet: z.array(z.enum(["eggless", "nut_free", "gluten_free", "jain", "vegan", "less_sugar"])).max(6).optional(),
    })
    .strict(),
  activities: z
    .object({
      ranked: z
        .array(z.object({ name: shortText(80), source: z.enum(["list", "mia", "host"]), id: z.string().max(40).optional() }).strict())
        .min(1, "Pick at least one activity, or tell me your own idea.")
        .max(6),
    })
    .strict(),
  /** Step 6d: party makeup or hair for mom, family or guests, at the pro's place before the party. */
  glam: z.union([
    z.object({ wanted: z.literal(false) }).strict(),
    z
      .object({
        wanted: z.literal(true),
        services: z.array(z.enum(["makeup", "hair"])).min(1, "Makeup, hair or both?").max(2),
        people: z.number().int().min(1, "For how many people?").max(15),
        for: z.array(z.enum(["mom", "family", "guests"])).min(1, "Who is it for?").max(3),
      })
      .strict(),
  ]),
  /** Flow 10 steps 6e/6f: the family's own pictures (none is fine) and how closely to follow them. */
  inspiration_decor: inspiration,
  inspiration_cake: inspiration,
  estimate_decor: estimate,
  estimate_cake: estimate,
  /** Flow 10 step 6g: quotes the family already has. Never shown to pros. */
  existing_quotes: z.union([
    z.object({ has: z.literal(false) }).strict(),
    z
      .object({
        has: z.literal(true),
        quotes: z
          .array(z.object({ area: z.enum(PRIORITY_AREAS), cents: z.number().int().positive().max(5_000_000).optional(), includes: shortText(300).optional() }).strict())
          .min(1, "Which one is the quote for?")
          .max(6),
      })
      .strict(),
  ]),
  budget_cents: z.number().int().positive().max(5_000_000),
  budget_firm: z.boolean(),
  /** Flow 10 step 7b: what matters most (and an optional second). */
  top_priority: z
    .object({ first: z.enum(TOP_PRIORITIES), second: z.enum(TOP_PRIORITIES).optional() })
    .strict()
    .refine((v) => v.first !== v.second, "Pick a different second choice, or leave it."),
  kids_ages: z.array(z.enum(["0-2", "3-5", "4-6", "6-8", "8-10", "10+"])).min(1),
  what_kids_remember: shortText(300),
  details: z
    .object({
      cultural_notes: shortText(300).optional(),
      allergens: z.array(shortText(40)).max(10).optional(),
      caterer_time: shortText(40).optional(),
      no_gos: z.array(shortText(80)).max(10).optional(),
    })
    .strict(),
  people: z.union([
    z.object({ just_me: z.literal(true) }).strict(),
    z.object({ name: shortText(60), whatsapp: z.string().regex(/^\+[1-9]\d{7,14}$/, "Please include the country code, like +1 or +91.").optional() }).strict(),
  ]),
  /** Flow 10 step 12b: a text when the package is ready. Only about this party. */
  text_me: z.union([
    z.object({ wanted: z.literal(false) }).strict(),
    z.object({ wanted: z.literal(true), phone: z.string().regex(/^\+[1-9]\d{7,14}$/, "Please check the number.") }).strict(),
  ]),
} as const;

export type Field = keyof typeof fieldSchemas;
export const FIELDS = Object.keys(fieldSchemas) as Field[];

export type Brief = { [K in Field]?: z.infer<(typeof fieldSchemas)[K]> } & {
  venue_options_shown?: boolean;
  /** Mia's own activity idea, kept so it doesn't change on reload (step 6c). */
  mia_activity_idea?: { name: string; description: string } | null;
  /** Fields answered "not sure yet": skipped now, revisited at the summary. */
  skipped?: string[];
};

export type ValidationResult = { ok: true; value: unknown } | { ok: false; reason: string };

export function validateAnswer(field: string, value: unknown, ctx: { today: string; config: Config }): ValidationResult {
  if (!(field in fieldSchemas)) return { ok: false, reason: `unknown field "${field}"` };
  const parsed = fieldSchemas[field as Field].safeParse(value);
  if (!parsed.success) return { ok: false, reason: friendly(field, parsed.error.issues[0]?.message) };

  if (field === "date") {
    const date = parsed.data as string;
    const earliest = shiftDate(ctx.today, ctx.config.timers.min_notice_days);
    if (date < ctx.today) return { ok: false, reason: "That date has passed. Which date is the party?" };
    if (date < earliest) {
      return {
        ok: false,
        reason: `MastiPop needs ${ctx.config.timers.min_notice_days} days' notice to plan a party. I can keep your plan for a later date.`,
      };
    }
  }
  return { ok: true, value: parsed.data };
}

function friendly(field: string, message?: string): string {
  if (message && !message.startsWith("Invalid") && !message.startsWith("Expected") && !message.includes("must")) return message;
  const asks: Partial<Record<string, string>> = {
    kids: "How many kids, roughly? A whole number is fine.",
    adults: "How many adults, roughly? A whole number is fine.",
    child: "Who's the party for? One or two names is fine.",
    budget_cents: "What budget feels comfortable, in dollars?",
    priorities: "Which of these matter to you: decor, cake, activities, photography, return gifts, rentals?",
    occasion: "Is it a birthday, a baby shower or something else?",
  };
  return asks[field] ?? `That doesn't look right for ${field.replace(/_/g, " ")}. Could you say it another way?`;
}
