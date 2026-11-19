// Code decides the next onboarding question (flow 05 order); Mia only phrases it.
// One question at a time, never a checklist.
import type { Config } from "@/config";
import { categoryOf } from "./categories";
import { permitDone, photosShowRange, returnGiftDone } from "./p0";
import type { VendorProfile } from "./profile";

export type VendorStepId = "1" | "2" | "2b" | "2c" | "3" | "4" | "5" | "6" | "6b" | "7" | "8" | "8e" | "8c" | "8a" | "8b" | "9" | "10" | "11" | "waitlisted";

export type VendorWidget =
  | "categories"
  | "source"
  | "name"
  | "city"
  | "phone"
  | "profile"
  | "photos"
  | "rate_card"
  | "travel_fee"
  | "area"
  | "legal_name"
  | "email"
  | "checkboxes"
  | "permit"
  | "category_ask"
  | "terms"
  | "preview"
  | "done"
  | "waitlisted";

export interface VendorStep {
  id: VendorStepId;
  widget: VendorWidget;
  /** Fields Mia may save at this step through save_vendor_field. Taps (codes, ticks, I agree) are not hers. */
  fields: string[];
  variant?: string;
  /** The flow 05 sample question; Mia rephrases it. */
  question: string;
}

const isBaker = (p: VendorProfile) => p.categories.some((c) => categoryOf(c).category === "cake");

function rangeHint(p: VendorProfile): string {
  if (p.categories.some((c) => ["decor", "balloons"].includes(c))) return "a backdrop or an outdoor setup";
  if (p.categories.includes("face_painting")) return "a few different designs";
  if (p.categories.includes("cakes")) return "a different cake design";
  if (p.categories.includes("photography")) return "an indoor and an outdoor shoot";
  return "a different setup";
}

const isActivity = (p: VendorProfile) => p.categories.some((c) => categoryOf(c).category === "activity");

export function nextVendorStep(p: VendorProfile, cfg: Config): VendorStep {
  if (p.waitlisted) {
    return { id: "waitlisted", widget: "waitlisted", fields: [], question: "We're starting in the South Bay. I'll save your profile and message you when we open near you." };
  }
  if (p.submitted || ["PRE_VETTED", "IN_REVIEW", "NEEDS_INFO", "APPROVED", "ACTIVE", "DECLINED"].includes(p.state)) {
    return {
      id: "11",
      widget: "done",
      fields: [],
      question:
        p.state === "APPROVED" || p.state === "ACTIVE"
          ? "You're live. I'll message you when a party fits."
          : "Thanks. The MastiPop team is reviewing your profile. I'll message you as soon as it's approved.",
    };
  }
  if (!p.categories.length) {
    return {
      id: "1",
      widget: "categories",
      fields: ["categories"],
      question: "Hi! I'm Mia from MastiPop. I bring party jobs to vendors near you, and you only take the ones you want. Joining is free. What do you do?",
    };
  }
  if (!p.sourceChoice) {
    return {
      id: "2",
      widget: "source",
      fields: ["source_link"],
      question: "Lovely. Where can I see your work? Any one is enough: your Instagram, Facebook page or website. Paste it below, or pick one of these.",
    };
  }
  if (!p.contactName) {
    return { id: "2b", widget: "name", fields: ["contact_name", "business_name"], question: "What's your name, and your business name if you have one?" };
  }
  if (!p.city || !p.homeZip) {
    return { id: "2c", widget: "city", fields: ["city", "home_zip"], question: "Which city do you work from? Your home ZIP helps me find parties near you." };
  }
  if (!p.phoneVerified) {
    return { id: "3", widget: "phone", fields: [], question: "What's your mobile number? I'll text a code to confirm it's you." };
  }
  if (!p.flags.profile_ok) {
    return {
      id: "4",
      widget: "profile",
      fields: ["display_name", "business_name", "bio"],
      question: "Here's your profile so far. Everything is editable, and nothing goes live until you say so.",
    };
  }
  const photosDone = photosShowRange(p.photos, cfg) || (p.hasLink && p.flags.photos_skipped === true);
  if (!photosDone) {
    const enough = new Set(p.photos.map((ph) => ph.sha256)).size >= cfg.vendor_p0.min_work_photos_alpha;
    return enough
      ? { id: "5", widget: "photos", variant: "more_photos", fields: [], question: `These look quite alike. Could you add a few more that show your range, like ${rangeHint(p)}?` }
      : {
          id: "5",
          widget: "photos",
          fields: [],
          question: `Add at least ${cfg.vendor_p0.min_work_photos_alpha} photos of your own past work. A mix of setups helps parents see your range.`,
        };
  }
  const confirmed = p.packages.some((k) => k.confirmed);
  if (!confirmed || !p.flags.prices_done) {
    const question = p.packages.length
      ? "Check each package and tap Confirm when the price is right. Add any others you offer."
      : isActivity(p)
        ? "Now your prices. What do you usually charge for a 2-hour kids' party? A rough price is fine for now."
        : "Now your prices. Tell me each package you offer and what it costs. A rough price is fine for now.";
    return { id: "6", widget: "rate_card", fields: ["package"], question };
  }
  if (!p.travelFeeRule) {
    return { id: "6b", widget: "travel_fee", fields: ["travel_fee_rule"], question: "Do you charge for travel? For example, free inside your city and a flat fee outside." };
  }
  if (!(p.serviceArea?.cities?.length || p.serviceArea?.miles) || !p.weekends) {
    return { id: "7", widget: "area", fields: ["service_area", "weekends"], question: "Where will you travel for parties, and are you open on weekends?" };
  }
  if (!p.legalName) {
    return { id: "8", widget: "legal_name", fields: ["legal_name"], question: "What's your full legal name? It stays private. Parents only see your display name." };
  }
  if (!p.emailVerified) {
    return { id: "8e", widget: "email", fields: [], question: "What's your email? I'll send a code there too, as a backup way to sign in." };
  }
  if (!p.ageConfirmed || p.whatsappOptIn !== true) {
    return {
      id: "8c",
      widget: "checkboxes",
      fields: [],
      question: "Two quick ones: please confirm you're 18 or older, and say OK to job alerts on WhatsApp, so I can reach you when a party fits.",
    };
  }
  if (isBaker(p) && !permitDone(p)) {
    return p.bakerPermit
      ? {
          id: "8a",
          widget: "permit",
          variant: "permit_photo",
          fields: [],
          question:
            p.bakerPermit === "cfo_class_a"
              ? "Please add a photo of your permit. In the pilot, families pay you directly for cake, and you confirm in the app when it arrives."
              : "Please add a photo of your permit.",
        }
      : { id: "8a", widget: "permit", fields: ["baker_permit"], question: "Which permit do you have?" };
  }
  const ca = p.categoryAnswers;
  if (p.categories.includes("return_gifts") && !returnGiftDone(p)) {
    return {
      id: "8b",
      widget: "category_ask",
      variant: "return_gift",
      fields: ["return_gift"],
      question: "A few return-gift questions: what's your minimum order, how many days' notice do you need, and can you deliver to the venue on party day?",
    };
  }
  if (p.categories.includes("face_painting") && typeof ca.cosmetic_grade !== "boolean") {
    return { id: "8b", widget: "category_ask", variant: "cosmetic_grade", fields: ["cosmetic_grade"], question: "Are your face paints cosmetic-grade?" };
  }
  if (p.categories.includes("slime_crafts") && typeof ca.borax_free !== "boolean") {
    return { id: "8b", widget: "category_ask", variant: "borax_free", fields: ["borax_free"], question: "Is your slime borax-free?" };
  }
  if (p.categories.includes("rentals")) {
    if (typeof ca.rents_jumpers !== "boolean") {
      return { id: "8b", widget: "category_ask", variant: "jumpers", fields: ["rents_jumpers"], question: "Do you rent jumpers or bounce houses?" };
    }
    if (ca.rents_jumpers && !p.documents.some((d) => d.kind === "insurance")) {
      return { id: "8b", widget: "category_ask", variant: "insurance", fields: [], question: "Please add a photo of your liability insurance certificate for jumpers." };
    }
  }
  if (!p.termsAccepted) {
    return { id: "9", widget: "terms", fields: [], question: "Almost there. Here's how working with MastiPop works, in plain words." };
  }
  return { id: "10", widget: "preview", fields: [], question: "Here's how parents see you. Tap Submit for review when you're happy." };
}

/** What a step still needs, in a few words, for the one reminder ("Next I just need …"). */
export const STEP_NEEDS: Record<VendorStepId, string> = {
  "1": "to know what you do",
  "2": "a link to your work, or a few details",
  "2b": "your name",
  "2c": "your city and ZIP",
  "3": "a code to confirm your mobile number",
  "4": "a quick check of your profile",
  "5": "a few photos of your work",
  "6": "your prices",
  "6b": "your travel fee",
  "7": "where you travel and your weekends",
  "8": "your full legal name (kept private)",
  "8e": "a code to confirm your email",
  "8c": "two quick ticks",
  "8a": "your baker permit",
  "8b": "a couple of questions about your service",
  "9": "your OK to the partner terms",
  "10": "a tap on Submit",
  "11": "nothing more",
  waitlisted: "nothing more",
};
