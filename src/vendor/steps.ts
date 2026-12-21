// Code decides the next onboarding question (flow 05 order); Mia only phrases it.
// One question at a time, never a checklist.
import type { Config } from "@/config";
import { activitiesToAge, agesNudge, nextActivityForAges } from "./activity-ages";
import { categoryLabel, categoryOf, doesWork, isStudioArea, SPECIALTIES } from "./categories";
import { cakeDeliveryDone, permitDone, photosShowRange, rentsJumpers, returnGiftDone, rentalDetailsDone } from "./p0";
import { nextUnpricedArea, pricingFor } from "./pricing";
import type { VendorProfile } from "./profile";

export type VendorStepId = "0" | "0e" | "0b" | "1" | "1b" | "1d" | "1t" | "1c" | "2" | "2w" | "2r" | "2b" | "2c" | "3" | "4" | "5" | "6" | "6b" | "7" | "7s" | "3e" | "8" | "8e" | "8c" | "8z" | "8a" | "8b" | "9" | "10" | "11" | "waitlisted";

export type VendorWidget =
  | "experience"
  | "early_email"
  | "motivation"
  | "categories"
  | "specialties"
  | "activity_ages"
  | "kids_seating"
  | "events"
  | "social"
  | "website"
  | "ratecard"
  | "name"
  | "city"
  | "phone"
  | "profile"
  | "photos"
  | "rate_card"
  | "travel_fee"
  | "area"
  | "legal_name"
  | "studio_address"
  | "email"
  | "zelle"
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
  /** Amounts the widget suggests, in cents (from config), e.g. cake delivery fees. */
  suggestCents?: Record<string, number>;
  /** Step 6: areas where an uploaded rate card or flyer is read into draft prices (config). */
  readAreas?: string[];
}

const isBaker = (p: VendorProfile) => p.categories.some((c) => categoryOf(c).category === "cake");

function rangeHint(p: VendorProfile): string {
  if (p.categories.includes("decor")) return "a backdrop or an outdoor setup";
  if (doesWork(p, "activities", "face_painting")) return "a few different designs";
  if (p.categories.includes("cakes")) return "a different cake design";
  if (p.categories.includes("photography")) return "an indoor and an outdoor shoot";
  return "a different setup";
}

/** Step 1b, one kind of work at a time, asked the way one party person asks another. */
const SPECIALTY_QUESTIONS: Record<string, string> = {
  decor:
    "Decoration covers so much, so tell me about your style. Is it mostly balloons, flowers, or a mix? Have you done bigger setups too, like a full venue, a mandap or a stage? Pick everything you've done.",
  activities: "Which activities and games have kids loved with you? Pick everything you've run, and anything you'd love to try.",
  photography: "What do you love capturing at parties? Pick everything you've done, and anything you'd love to try.",
  cakes: "What do you love baking for parties? Pick everything you make, and anything you'd love to try.",
  return_gifts: "What kind of return gifts do you make? Pick everything that fits.",
  rentals: "What do you rent out for parties? Pick everything you have.",
};

export function nextVendorStep(p: VendorProfile, cfg: Config): VendorStep {
  if (p.waitlisted) {
    return { id: "waitlisted", widget: "waitlisted", fields: [], question: "We're starting in the Bay Area, so we're not near you just yet. I'll save your profile and message you as soon as we open in your area." };
  }
  if (p.submitted || ["PRE_VETTED", "IN_REVIEW", "NEEDS_INFO", "APPROVED", "ACTIVE", "DECLINED"].includes(p.state)) {
    return {
      id: "11",
      widget: "done",
      fields: [],
      variant: p.state === "NEEDS_INFO" ? "needs_info" : p.state === "DECLINED" ? "declined" : p.state === "APPROVED" || p.state === "ACTIVE" ? "approved" : "in_review",
      question:
        p.state === "APPROVED" || p.state === "ACTIVE"
          ? "You're live, and we're so happy to have you. I'll message you when a party fits."
          : p.state === "NEEDS_INFO"
            ? "The MastiPop team has a question for you. Answer below and I'll pass it straight on."
            : p.state === "DECLINED"
              ? "Thank you for taking the time to apply. We can't add your profile right now, and we'd love to hear from you again later."
              : "Thank you, this looks wonderful. The MastiPop team is looking at your profile now, and I'll message you as soon as it's approved.",
    };
  }
  if (p.experience === null) {
    return {
      id: "0",
      widget: "experience",
      fields: ["experience", "categories", "specialties", "events_done"],
      question:
        "Hi, I'm Mia from MastiPop, and I'm so glad you're here. We plan parties all around the Bay Area, from kids' birthdays to bridal and baby showers and corporate events, and we'd love to have talented pros like you bringing them to life. How long have you been making parties special?",
    };
  }
  // Step 0e (founder 2026-12-08): their email right after the first tap, so a pro who leaves can be
  // reached and can finish on any device. Saved unconfirmed; the code comes at step 3e.
  if (!p.contactEmail && !p.email) {
    return {
      id: "0e",
      widget: "early_email",
      fields: ["contact_email"],
      question: "Lovely. What's your email? I'll save your progress, so you can finish anytime, on any device.",
    };
  }
  if (!p.motivations.length) {
    return {
      id: "0b",
      widget: "motivation",
      fields: ["motivations"],
      question: "What would make partnering with MastiPop worth it for you? Pick anything that matters, so I know what to look out for.",
    };
  }
  if (!p.categories.length || !p.categoriesConfirmed) {
    return {
      id: "1",
      widget: "categories",
      fields: ["categories"],
      question: p.categories.length
        ? "From what you've told me, I've picked these. Is there any other area you're great at?"
        : "Where does your expertise lie? Pick every area you work in, and next I'd love to hear what you've done in each.",
    };
  }
  // Step 1d (founder 2026-12-11): right after their activities, each one in turn: the youngest safe age
  // and the ages it suits best. Taps only; skipping is fine and never blocks them.
  if (p.specialtiesConfirmed.includes("activities")) {
    const next = nextActivityForAges(p);
    if (next) {
      const all = activitiesToAge(p);
      const first = all.every((a) => !(a.key in p.activityAges));
      const nudge = first ? agesNudge(all.length) : null;
      // Our own labels read lower-case mid-sentence; their own words stay as they wrote them.
      const name = next.key === next.label ? next.label : next.label.toLowerCase();
      const ask = `what's the youngest age it's safe for, and which ages enjoy it most?`;
      return {
        id: "1d",
        widget: "activity_ages",
        variant: next.key,
        fields: [],
        question: first
          ? all.length > 1
            ? `You run a few different activities, so let's go through each one. ${nudge} First, ${name}: ${ask}`
            : `For ${name}, ${ask}`
          : `Next, ${name}: ${ask}`,
      };
    }
  }
  // Step 1t (founder 2026-12-11): once for the activities area, after the ages.
  if (p.specialtiesConfirmed.includes("activities") && p.categories.includes("activities")) {
    if (!p.kidsSeating) {
      return {
        id: "1t",
        widget: "kids_seating",
        variant: "brings",
        fields: [],
        question: "One practical thing: if the venue doesn't have kids' tables and chairs, can you bring them?",
      };
    }
    if (p.kidsSeating.brings && p.kidsSeating.costsMore === null) {
      return { id: "1t", widget: "kids_seating", variant: "cost", fields: [], question: "That's so helpful. Does bringing them change your price?" };
    }
  }
  const toAsk = p.categories.find((c) => SPECIALTIES[c] && !p.specialtiesConfirmed.includes(c));
  if (toAsk) {
    const heard = (p.specialties[toAsk] ?? []).length > 0;
    return {
      id: "1b",
      widget: "specialties",
      variant: toAsk,
      fields: ["specialties"],
      question: heard
        ? `From what you've told me, I've ticked what I heard about your ${categoryLabel(toAsk).toLowerCase()} work. Have you done any of the others too, or is there something here you'd love to try?`
        : (SPECIALTY_QUESTIONS[toAsk] ?? `Tell me more about your ${categoryLabel(toAsk).toLowerCase()} work. What have you done before?`),
    };
  }
  if (p.eventsDone === null) {
    return {
      id: "1c",
      widget: "events",
      fields: ["events_done"],
      question: "And which kinds of events have you done? We plan all sorts of parties across the Bay Area, so this helps me bring you the ones you'll enjoy.",
    };
  }
  // Step 2 (founder 2026-12-04): their page first, then website, then rate card. If they have a page they
  // share it; with none, their photos (step 5, can't be skipped) show their work. Prices come from a rate
  // card, their website, or we make them together.
  const social = p.links.some((l) => l.kind === "instagram" || l.kind === "facebook");
  const website = p.links.some((l) => l.kind === "website");
  if (!social && !p.noSocial) {
    return {
      id: "2",
      widget: "social",
      fields: ["source_link"],
      question: "I'd love to see your work. Do you have an Instagram or Facebook page for it? Share the handle or link below.",
    };
  }
  if (!website && !p.noWebsite) {
    return { id: "2w", widget: "website", fields: ["source_link"], question: "Do you have a website too? Share the address below." };
  }
  if (!p.ratecard) {
    return {
      id: "2r",
      widget: "ratecard",
      ...(website ? { variant: "has_website" } : {}),
      fields: [],
      question: website
        ? "Have you made a rate card yet? Upload it here, or tell me if your prices are on your website. No rate card? No problem, we'll make one together in a few steps."
        : social
          ? "Have you made a rate card yet? Upload it here. No rate card? No problem, we'll make one together in a few steps."
          : `No page online is fine: in a few steps you'll add ${cfg.vendor_p0.min_work_photos_alpha} to 5 photos of parties you've done, so clients can see your work. Have you made a rate card yet? Upload it here. No rate card? No problem, we'll make one together.`,
    };
  }
  if (!p.contactName) {
    return { id: "2b", widget: "name", fields: ["contact_name", "business_name"], question: "And what should I call you? Your business name too, if you have one." };
  }
  if (!p.city || !p.homeZip) {
    return { id: "2c", widget: "city", fields: ["city", "home_zip"], question: "Which city are you based in? Your ZIP helps me find parties close to you." };
  }
  if (!cfg.vendor_onboarding.phone_code_at_signup) {
    // Pilot: no text code. The number is saved as given; the founder confirms it with a call.
    if (!p.phone && !p.phoneVerified) {
      return { id: "3", widget: "phone", variant: "number_only", fields: [], question: "What's the best mobile number for you? Someone from the MastiPop team may give you a quick call to say hello." };
    }
    if (!p.emailVerified) {
      return p.contactEmail
        ? { id: "3e", widget: "email", variant: "known", fields: [], question: `Now a quick code to ${p.contactEmail}, to confirm it's yours. It's how you'll sign back in to finish later.` }
        : { id: "3e", widget: "email", fields: [], question: "And your email? I'll send a quick code there. It's how you'll sign back in to finish later." };
    }
  } else if (!p.phoneVerified) {
    return { id: "3", widget: "phone", fields: [], question: "What's the best mobile number for you? I'll text a quick code to make sure it's really you." };
  }
  if (!p.flags.profile_ok) {
    return {
      id: "4",
      widget: "profile",
      fields: ["display_name", "business_name", "bio"],
      question: "Here's how your profile is shaping up. Change anything you like. Nothing goes live until you're happy with it.",
    };
  }
  const photosDone = photosShowRange(p.photos, cfg) || (p.hasLink && p.flags.photos_skipped === true);
  if (!photosDone) {
    const enough = new Set(p.photos.map((ph) => ph.sha256)).size >= cfg.vendor_p0.min_work_photos_alpha;
    return enough
      ? { id: "5", widget: "photos", variant: "more_photos", fields: [], question: `These are lovely. They look quite alike, though. Do you have a few that show your range, like ${rangeHint(p)}?` }
      : {
          id: "5",
          widget: "photos",
          fields: [],
          question: p.hasLink
            ? `Now the fun part: your work. Add ${cfg.vendor_p0.min_work_photos_alpha} to 5 photos of parties you've done. A mix of setups helps clients see everything you can do. Only your own work, please.`
            : `Since there's no page for me to look at, please add ${cfg.vendor_p0.min_work_photos_alpha} to 5 photos of parties you've done yourself. Please keep them real and your own: the MastiPop team checks every photo, and a profile with photos that aren't yours can't be approved.`,
        };
  }
  const confirmed = p.packages.some((k) => k.confirmed);
  if (!confirmed || !p.flags.prices_done) {
    const area = nextUnpricedArea(p.categories, p.packages.filter((k) => k.confirmed).map((k) => k.category));
    const drafts = p.packages.some((k) => !k.confirmed);
    const question = drafts
      ? "Here's what I noted. Tap Confirm on each one when the price looks right, and add anything else you offer."
      : area && confirmed
        ? `That's a great start. Now for your ${categoryLabel(area).toLowerCase()}. ${pricingFor(area).question.replace("Let's talk prices, on your terms. ", "")}`
        : area
          ? pricingFor(area).question
          : "Is there anything else you'd like to add, or is that everything for now?";
    const readAreas = p.categories.filter((c) => cfg.vendor_onboarding.read_rate_card_areas.includes(c));
    return { id: "6", widget: "rate_card", variant: area ?? p.categories[0], fields: ["package"], question, ...(readAreas.length ? { readAreas } : {}) };
  }
  // Makeup and hair happen at the pro's own place: no travel, so no travel fee to ask about.
  const studioOnly = p.categories.length > 0 && p.categories.every(isStudioArea);
  if (!p.travelFeeRule && !studioOnly) {
    return { id: "6b", widget: "travel_fee", fields: ["travel_fee_rule"], question: "Do you charge for travel? Some pros are free inside their city and add a flat fee further out." };
  }
  if (!(p.serviceArea?.cities?.length || p.serviceArea?.miles) || !p.weekends) {
    return {
      id: "7",
      widget: "area",
      fields: ["service_area", "weekends"],
      question: studioOnly ? "Which cities do your clients usually come from, and do you work weekends?" : "Where are you happy to travel for parties, and do you work weekends?",
    };
  }
  if (p.categories.some(isStudioArea) && !p.studioAddress) {
    return {
      id: "7s",
      widget: "studio_address",
      fields: ["studio_address"],
      question: "Clients come to you for makeup and hair before the party. What's the address of your place? We only share it with a client after they book.",
    };
  }
  if (!p.legalName) {
    return { id: "8", widget: "legal_name", fields: ["legal_name"], question: "What's your full legal name? It stays private, just for our records. Clients only see your display name." };
  }
  if (!p.emailVerified) {
    return p.contactEmail
      ? { id: "8e", widget: "email", variant: "known", fields: [], question: `Now a quick code to ${p.contactEmail}, so you always have a backup way to sign in.` }
      : { id: "8e", widget: "email", fields: [], question: "And your email? I'll send a code there too, so you always have a backup way to sign in." };
  }
  if (!p.ageConfirmed || !p.contactChannel) {
    return {
      id: "8c",
      widget: "checkboxes",
      fields: [],
      question: "Two quick ones: please confirm you're 18 or older, and tell me how you'd like to hear about new parties, on WhatsApp or by text. Each message has a link to MastiPop, where you see the details and accept with a tap.",
    };
  }
  if (!p.zelle) {
    return p.phone
      ? { id: "8z", widget: "zelle", variant: "same_as_phone", fields: [], question: `MastiPop pays you by Zelle. Is your Zelle the same as your mobile, ${masked(p.phone)}?` }
      : { id: "8z", widget: "zelle", variant: "other", fields: [], question: "MastiPop pays you by Zelle. What's the phone number or email on your Zelle?" };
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
              ? "Please add a photo of your permit. In the pilot, clients pay you directly for cake, and you confirm in the app when it arrives."
              : "Please add a photo of your permit.",
        }
      : { id: "8a", widget: "permit", fields: ["baker_permit"], question: "Which baking permit do you have? It helps me send you the right cake requests." };
  }
  if (isBaker(p) && !cakeDeliveryDone(p)) {
    const usd = (c: number) => `$${c / 100}`;
    const same = cfg.cake.delivery_recommended_same_city_cents;
    const bay = cfg.cake.delivery_recommended_bay_area_cents;
    return {
      id: "8b",
      widget: "category_ask",
      variant: "cake_delivery",
      fields: [],
      question: `Can you deliver cakes to the party venue? MastiPop prefers it, so the family doesn't have to pick up. If you can, we recommend ${usd(same)} in ${p.city ?? "your own city"} and ${usd(bay)} to other Bay Area cities.`,
      suggestCents: { same_city: same, bay_area: bay },
    };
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
  if (doesWork(p, "activities", "face_painting") && typeof ca.cosmetic_grade !== "boolean") {
    return { id: "8b", widget: "category_ask", variant: "cosmetic_grade", fields: ["cosmetic_grade"], question: "One thing clients often ask: are your face paints cosmetic-grade?" };
  }
  if (doesWork(p, "activities", "slime") && typeof ca.borax_free !== "boolean") {
    return { id: "8b", widget: "category_ask", variant: "borax_free", fields: ["borax_free"], question: "One thing clients often ask: is your slime borax-free?" };
  }
  if (p.categories.includes("rentals")) {
    if (!rentalDetailsDone(p)) {
      return {
        id: "8b",
        widget: "category_ask",
        variant: "rental_details",
        fields: [],
        question: "A few things clients and venues always ask about rentals: delivery, setup, a generator for outdoor parties, and how long a rental covers. Tell me what you charge for each.",
      };
    }
    const jumpers = rentsJumpers(p);
    if (jumpers === undefined) {
      return { id: "8b", widget: "category_ask", variant: "jumpers", fields: ["rents_jumpers"], question: "Do you rent out jumpers or bounce houses?" };
    }
    if (jumpers && typeof ca.has_jumper_insurance !== "boolean") {
      return {
        id: "8b",
        widget: "category_ask",
        variant: "insurance",
        fields: ["has_jumper_insurance"],
        question: "Do you have liability insurance for your jumpers? It's not required. Some venues ask for it, so knowing helps me send you the right parties.",
      };
    }
  }
  if (!p.termsAccepted) {
    return { id: "9", widget: "terms", fields: [], question: "You're nearly there. Here's how working together works, in plain words." };
  }
  return { id: "10", widget: "preview", fields: [], question: "Here's how clients will see you. Tap Submit for review when you're happy with it." };
}

/** What a step still needs, in a few words, for the one reminder ("the next bit is …"). */
export const STEP_NEEDS: Record<VendorStepId, string> = {
  "0": "how long you've been doing parties",
  "0e": "your email, so you can finish anytime",
  "0b": "what would make MastiPop worth it for you",
  "1": "picking your areas of expertise",
  "1b": "a little more about what you've done",
  "1d": "the ages each of your activities suits",
  "1t": "whether you can bring kids' tables and chairs",
  "1c": "the kinds of events you've done",
  "2": "your Instagram or Facebook page",
  "2w": "your website, if you have one",
  "2r": "your rate card, if you have one",
  "2b": "your name",
  "2c": "your city and ZIP",
  "3": "your mobile number",
  "3e": "a code to confirm your email",
  "4": "a quick check of your profile",
  "5": "a few photos of your work",
  "6": "your prices",
  "6b": "your travel fee",
  "7": "where you travel and your weekends",
  "7s": "the address where clients come to you",
  "8": "your full legal name (kept private)",
  "8e": "a code to confirm your email",
  "8c": "two quick taps: your age and how you'd like job alerts",
  "8z": "your Zelle, so we can pay you",
  "8a": "your baker permit",
  "8b": "a couple of questions about your service",
  "9": "a look at how working together works",
  "10": "one tap to send your profile for review",
  "11": "nothing more",
  waitlisted: "nothing more",
};

/** "(408) ••• 0142": enough to recognise their number, not the whole of it. */
function masked(e164: string): string {
  const d = e164.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ••• ${d.slice(6)}` : "on file";
}
