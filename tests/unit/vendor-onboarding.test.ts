// Flow 05 rules and business-rules.md §7 (Vendor P0), §8, §9, §1.3, as table-driven cases.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { checkTransition } from "@/state/machines";
import { categoryOf, isStudioArea, VENDOR_CHIPS } from "@/vendor/categories";
import { stageFor } from "@/vendor/stages";
import { inLaunchArea } from "@/vendor/launch-area";
import { missingBeforeSubmit, missingBeforeTerms, nextMissingLabel, photosShowRange } from "@/vendor/p0";
import { emptyProfile, openingAnswered, type VendorProfile } from "@/vendor/profile";
import { runPrevetting } from "@/vendor/prevetting";
import { checkVendorField } from "@/vendor/fields";
import { AREA_PRICING, pricingFor } from "@/vendor/pricing";
import { checkPackage, describePrice, examplePriceCents, publicPriceCents } from "@/vendor/rate-card";
import { detectSource, handleLooksLike } from "@/vendor/sources";
import { nextVendorStep } from "@/vendor/steps";
import { termsSummary } from "@/vendor/terms";

const RENTAL_DETAILS = {
  delivery: "included",
  setup: "included",
  generator: "included",
  hours_included: null,
  setup_timing: "party_day",
  pickup_timing: "after_party",
} as const;

const confirmedPackage = { id: "p1", category: "decor", name: "Classic garland", priceRule: "flat" as const, baseCents: 32000, publicPriceCents: 32000, confirmed: true };
const photos = (setups: string[]) => setups.map((s, i) => ({ id: `ph${i}`, sha256: `hash${i}`, setup: s }));

/** Step 2 done: an Instagram page, no website, prices to be made together. */
const work: Partial<VendorProfile> = {
  links: [{ kind: "instagram", url: "https://www.instagram.com/example.balloons", ownerChecked: false }],
  hasLink: true,
  noWebsite: true,
  ratecard: "together",
};

/** A decorator who has given everything P0 asks for, except terms. */
function readyForTerms(over: Partial<VendorProfile> = {}): VendorProfile {
  return {
    ...emptyProfile("v1"),
    ...openingAnswered(),
    state: "PROFILE_DRAFT",
    categories: ["decor"],
    ...work,
    contactName: "Meena Rao",
    businessName: "Example Balloons",
    displayName: "Meena R.",
    city: "Fremont",
    homeZip: "94538",
    phone: "+15105550101",
    phoneVerified: true,
    flags: { profile_ok: true, prices_done: true },
    photos: photos(["arch", "backdrop", "table"]),
    packages: [confirmedPackage],
    travelFeeRule: { free_cities: ["Fremont"], fee_outside_cents: 2000 },
    serviceArea: { cities: ["Fremont", "Milpitas"] },
    weekends: { sat: true, sun: true },
    legalName: "Meena Rao",
    email: "meena@example.com",
    emailVerified: true,
    ageConfirmed: true,
    whatsappOptIn: false,
    contactChannel: "sms",
    zelle: "+15105550101",
    ...over,
  };
}

describe("the opening: about them first, then what they offer (flow 05 steps 0 to 1b)", () => {
  const fresh = (over: Partial<VendorProfile> = {}) => nextVendorStep({ ...emptyProfile("v1"), ...over }, config);

  it("a new pro is welcomed with one warm question they answer with a tap, not asked to type", () => {
    const step = fresh();
    expect(step).toMatchObject({ id: "0", widget: "experience" });
    expect(step.question).toMatch(/so glad you're here/);
    expect(step.question).toMatch(/How long have you been making parties special\?$/);
  });

  it("then their email, saved unconfirmed, so they can finish anytime (step 0e, founder 2026-12-08)", () => {
    const step = fresh({ experience: "10_plus" });
    expect(step).toMatchObject({ id: "0e", widget: "early_email", fields: ["contact_email"] });
    expect(step.question).toMatch(/What's your email\?/);
    expect(step.question).toMatch(/finish anytime, on any device/);
    // Signed in with an email code already: not asked again.
    expect(fresh({ experience: "10_plus", email: "pro@example.com", emailVerified: true }).id).toBe("0b");
  });

  it("then what matters to them; a typed story is welcome but never required", () => {
    const mail = { contactEmail: "pro@example.com" };
    expect(fresh({ ...mail, experience: "10_plus" })).toMatchObject({ id: "0b", widget: "motivation" });
    expect(fresh({ ...mail, experience: "1_3", story: "Mostly balloon garlands for first birthdays" }).id).toBe("0b");
  });

  it("then what they bring to a party; kinds Mia picked from their story wait for their tap", () => {
    const base = { experience: "3_10", contactEmail: "pro@example.com", motivations: ["more_bookings"] };
    expect(fresh(base)).toMatchObject({ id: "1", widget: "categories" });
    const prepicked = fresh({ ...base, categories: ["decor"] });
    expect(prepicked.id).toBe("1");
    expect(prepicked.question).toMatch(/I've picked these/);
  });

  it("step 1 asks for areas of expertise, never a flat list of crafts", () => {
    expect(VENDOR_CHIPS.map((c) => c.label)).toEqual(["Decoration", "Activities and games", "Photo and video", "Cakes and desserts", "Return gifts", "Rentals", "Party makeup", "Party hair styling"]);
    expect(fresh({ experience: "3_10", contactEmail: "pro@example.com", motivations: ["m"] }).question).toMatch(/Where does your expertise lie\?/);
  });

  it("then, one area at a time, what they've done (and would love to try), then the events they've done", () => {
    const base = { experience: "3_10", contactEmail: "pro@example.com", motivations: ["more_bookings"], categoriesConfirmed: true };
    const decor = fresh({ ...base, categories: ["decor", "activities"] });
    expect(decor).toMatchObject({ id: "1b", widget: "specialties", variant: "decor" });
    expect(decor.question).toMatch(/balloons, flowers, or a mix/);
    expect(decor.question).toMatch(/mandap/);
    // What Mia heard in their story is ticked, but the list still shows, so they can add what else they've done.
    const heard = fresh({ ...base, categories: ["decor", "activities"], specialties: { decor: ["balloon_garlands"] } });
    expect(heard).toMatchObject({ id: "1b", variant: "decor" });
    expect(heard.question).toMatch(/I've ticked what I heard/);
    expect(fresh({ ...base, categories: ["decor", "activities"], specialtiesConfirmed: ["decor"] })).toMatchObject({ id: "1b", variant: "activities" });
    // Once every area is done ("Not sure yet" counts), the events they've done, asked once.
    const events = fresh({ ...base, categories: ["decor"], specialtiesConfirmed: ["decor"] });
    expect(events).toMatchObject({ id: "1c", widget: "events" });
    expect(events.question).toMatch(/all sorts of parties across the Bay Area/);
    expect(fresh({ ...base, categories: ["decor"], specialtiesConfirmed: ["decor"], eventsDone: [] }).id).toBe("2");
  });

  it("never says vendor or parents, and stays calm: one exclamation mark at most", () => {
    const seen: string[] = [];
    let p: VendorProfile = { ...emptyProfile("v1") };
    const fill: Partial<VendorProfile>[] = [
      { experience: "3_10" },
      { contactEmail: "pro@example.com" },
      { motivations: ["more_bookings"] },
      { categories: ["decor", "cakes"], categoriesConfirmed: true },
      { specialtiesConfirmed: ["decor"] },
      { specialtiesConfirmed: ["decor", "cakes"] },
      { eventsDone: ["kids_birthdays"] },
    ];
    for (const f of fill) {
      seen.push(nextVendorStep(p, config).question);
      p = { ...p, ...f };
    }
    const later: Partial<VendorProfile>[] = [{ links: [], hasLink: false }, { contactName: null }, { phoneVerified: false }, { photos: [] }, { packages: [] }, { travelFeeRule: null }, { legalName: null }, { emailVerified: false }, { categories: ["cakes"] }, {}, { termsAccepted: true }, { submitted: true }, { waitlisted: true }];
    for (const o of later) seen.push(nextVendorStep(readyForTerms(o), config).question);
    for (const q of seen) {
      expect(q).not.toMatch(/vendor/i);
      // Parties include bridal showers and corporate events: the people who book are clients, not parents.
      expect(q).not.toMatch(/\bparents?\b|\bfamil(y|ies)\b/i);
      expect((q.match(/!/g) ?? []).length).toBeLessThanOrEqual(1);
    }
  });
});

// Founder 2026-12-04: Instagram or Facebook first (handle required if they have one), then website,
// then rate card. No page at all is fine: their photos (step 5) show their work instead. Prices come from
// a rate card, the website, or are made together.
describe("their work online (step 2)", () => {
  const ig = { kind: "instagram", url: "https://www.instagram.com/x", ownerChecked: false };
  const site = { kind: "website", url: "https://example.com", ownerChecked: false };
  const at2 = (over: Partial<VendorProfile>) => nextVendorStep({ ...emptyProfile("v1"), ...openingAnswered(), categories: ["decor"], categoriesConfirmed: true, ...over }, config);

  it("asks first for their Instagram or Facebook page", () => {
    const step = at2({});
    expect(step).toMatchObject({ id: "2", widget: "social" });
    expect(step.question).toMatch(/Instagram or Facebook/);
  });
  it("then their website, whether or not they have a page", () => {
    expect(at2({ links: [ig], hasLink: true })).toMatchObject({ id: "2w", widget: "website" });
    expect(at2({ noSocial: true })).toMatchObject({ id: "2w", widget: "website" });
  });
  it("with no page and no website they carry on to the rate card, and are told their photos will show their work", () => {
    const step = at2({ noSocial: true, noWebsite: true });
    expect(step).toMatchObject({ id: "2r", widget: "ratecard" });
    expect(step.variant).toBeUndefined();
    expect(step.question).toMatch(/3 to 5 photos/);
  });
  it("then, with no page, photos are required: they can't be skipped", () => {
    const later = readyForTerms({ links: [], hasLink: false, noSocial: true, ratecard: "together", photos: [], flags: { profile_ok: true, photos_skipped: true } });
    expect(nextVendorStep(later, config).id).toBe("5");
  });
  it("then the rate card; 'my website has my prices' is offered only when there's a website", () => {
    expect(at2({ links: [ig], hasLink: true, noWebsite: true })).toMatchObject({ id: "2r", widget: "ratecard" });
    expect(at2({ links: [ig], hasLink: true, noWebsite: true }).variant).toBeUndefined();
    expect(at2({ links: [ig, site], hasLink: true })).toMatchObject({ id: "2r", variant: "has_website" });
    expect(at2({ noSocial: true, links: [site], hasLink: true })).toMatchObject({ id: "2r", variant: "has_website" });
  });
  it.each(["uploaded", "on_website", "together"] as const)("rate card answered (%s): on to their name", (ratecard) => {
    expect(at2({ links: [ig, site], hasLink: true, ratecard }).id).toBe("2b");
  });
});

describe("next question (code decides, flow 05 order)", () => {
  it.each<[string, Partial<VendorProfile>, string]>([
    ["once the opening is done, they're asked what they do", {}, "1"],
    ["then where to see their work", { categories: ["decor"] }, "2"],
    ["their work online done → name", { categories: ["decor"], ...work }, "2b"],
    ["then city", { categories: ["decor"], ...work, contactName: "Meena" }, "2c"],
    ["then the phone code", { categories: ["decor"], ...work, contactName: "Meena", city: "Fremont", homeZip: "94538" }, "3"],
  ])("%s", (_, over, step) => {
    expect(nextVendorStep({ ...emptyProfile("v1"), ...openingAnswered(), categoriesConfirmed: !!over.categories, ...over }, config).id).toBe(step);
  });

  it("walks the rest in order, one missing item at a time", () => {
    const full = readyForTerms();
    const order: [Partial<VendorProfile>, string][] = [
      [{ flags: {} }, "4"],
      [{ photos: [] }, "5"],
      [{ packages: [] }, "6"],
      [{ flags: { profile_ok: true } }, "6"],
      [{ travelFeeRule: null }, "6b"],
      [{ serviceArea: null }, "7"],
      [{ weekends: null }, "7"],
      [{ legalName: null }, "8"],
      [{ emailVerified: false }, "3e"],
      [{ ageConfirmed: false }, "8c"],
      [{ contactChannel: null }, "8c"],
      [{ zelle: null }, "8z"],
      [{}, "9"],
      [{ termsAccepted: true }, "10"],
      [{ termsAccepted: true, state: "IN_REVIEW", submitted: true }, "11"],
    ];
    for (const [over, step] of order) expect(nextVendorStep({ ...full, ...over }, config).id, JSON.stringify(over)).toBe(step);
  });

  // Pilot: no text code at sign-up (Twilio can't text until the company is registered). The pro types
  // their number, it's saved as given, and the founder confirms it with a call. Email gets a code.
  describe("the mobile number, while sign-up texts are off (vendor_onboarding.phone_code_at_signup)", () => {
    const at3 = { categories: ["decor"], categoriesConfirmed: true, ...work, contactName: "Meena", city: "Fremont", homeZip: "94538" };
    const on = { ...config, vendor_onboarding: { ...config.vendor_onboarding, phone_code_at_signup: true } };
    const next = (over: Partial<VendorProfile>, cfg = config) => nextVendorStep({ ...emptyProfile("v1"), ...openingAnswered(), ...at3, ...over }, cfg);

    it("is off in config for the pilot", () => {
      expect(config.vendor_onboarding.phone_code_at_signup).toBe(false);
    });
    it("asks for the number only, with no code", () => {
      const step = next({});
      expect(step).toMatchObject({ id: "3", widget: "phone", variant: "number_only" });
      expect(step.question).not.toMatch(/code/i);
    });
    it("once the number is saved, asks for email with a code (their way to sign back in), still in About you", () => {
      const step = next({ phone: "+15105550101" });
      expect(step).toMatchObject({ id: "3e", widget: "email" });
      expect(step.question).toMatch(/sign back in/);
      expect(next({ phone: "+15105550101", email: "m@example.com", emailVerified: true }).id).toBe("4");
    });
    it("a saved number counts for P0 without a code; with codes on, it must be confirmed", () => {
      const unconfirmed = readyForTerms({ phoneVerified: false });
      expect(missingBeforeTerms(unconfirmed, config)).not.toContain("phone_verified");
      expect(missingBeforeTerms(readyForTerms({ phone: null, phoneVerified: false }), config)).toContain("phone_verified");
      expect(missingBeforeTerms(unconfirmed, on)).toContain("phone_verified");
    });
    it("with codes on, the phone step asks for a code as before", () => {
      expect(next({}, on)).toMatchObject({ id: "3", widget: "phone" });
      expect(next({}, on).variant).toBeUndefined();
      expect(next({ phone: "+15105550101" }, on).id).toBe("3");
    });
  });

  describe("how they're paid (Zelle), in Last details", () => {
    it("asks if their Zelle is the same as their mobile, showing the number masked", () => {
      const step = nextVendorStep(readyForTerms({ zelle: null }), config);
      expect(step).toMatchObject({ id: "8z", widget: "zelle", variant: "same_as_phone" });
      expect(step.question).toContain("Is your Zelle the same as your mobile, (510) ••• 0101?");
      expect(step.question).not.toContain("555");
    });
    it("with no mobile on file, asks for the Zelle phone or email", () => {
      const step = nextVendorStep(readyForTerms({ zelle: null, phone: null, phoneVerified: true }), config);
      expect(step).toMatchObject({ id: "8z", widget: "zelle", variant: "other" });
    });
  });

  describe("prices are asked in each area's own words", () => {
    const at6 = (over: Partial<VendorProfile>) => nextVendorStep(readyForTerms({ packages: [], flags: { profile_ok: true }, ...over }), config);
    it.each([
      ["decor", /setups/, ["flat"]],
      ["activities", /per kid.*price for a group.*by the hour/, ["tiered", "per_head", "hourly", "flat"]],
      ["photography", /by the hour or for the event/, ["hourly", "flat"]],
      ["cakes", /cake/, ["flat"]],
      ["return_gifts", /per gift/, ["per_head", "flat"]],
      ["rentals", /bounce house/, ["flat", "hourly"]],
    ])("%s", (area, words, rules) => {
      const step = at6({ categories: [area] });
      expect(step.id).toBe("6");
      expect(step.variant).toBe(area);
      expect(step.question).toMatch(words);
      expect(pricingFor(area).rules).toEqual(rules);
    });

    it("an activity host is never asked about packages", () => {
      const step = at6({ categories: ["activities"] });
      expect(step.question).not.toMatch(/package/i);
      expect(pricingFor("activities").noun).toBe("activity");
    });

    it("walks to the next area once one is priced", () => {
      const step = at6({ categories: ["decor", "activities"], packages: [confirmedPackage] });
      expect(step.variant).toBe("activities");
      expect(step.question).toMatch(/^That's a great start\. Now for your activities and games\. How do you charge/);
    });

    it("asks to confirm drafts first", () => {
      const step = at6({ packages: [{ ...confirmedPackage, confirmed: false }] });
      expect(step.question).toMatch(/Tap Confirm/);
    });

    it("once every area is priced, asks if that's everything", () => {
      expect(at6({ packages: [confirmedPackage] }).question).toMatch(/everything for now/);
    });

    it("works for any area MastiPop has", () => {
      for (const c of VENDOR_CHIPS) expect(AREA_PRICING[c.id], c.id).toBeDefined();
    });
  });

  it("asks a vendor who quit after step 4 only for the next missing item", () => {
    const back = { ...emptyProfile("v1"), ...openingAnswered(), categories: ["decor"], ...work, contactName: "Meena", city: "Fremont", homeZip: "94538", phone: "+15105550101", email: "m@example.com", emailVerified: true, flags: { profile_ok: true } };
    const step = nextVendorStep(back, config);
    expect(step.id).toBe("5");
    expect(step.question).toMatch(/photos/i);
  });

  it("a vendor outside the launch area is waitlisted", () => {
    expect(nextVendorStep({ ...emptyProfile("v1"), waitlisted: true }, config).id).toBe("waitlisted");
  });

  it("a link counts as work proof, so photos can be skipped", () => {
    expect(nextVendorStep(readyForTerms({ photos: [], hasLink: true, flags: { profile_ok: true, prices_done: true, photos_skipped: true } }), config).id).toBe("9");
  });

  it("3 photos of the same setup: Mia asks for more and names what kind", () => {
    const step = nextVendorStep(readyForTerms({ photos: photos(["arch", "arch", "arch"]) }), config);
    expect(step.id).toBe("5");
    expect(step.variant).toBe("more_photos");
    expect(step.question).toMatch(/look quite alike/);
    expect(photosShowRange(photos(["arch", "arch", "arch"]), config)).toBe(false);
    expect(photosShowRange(photos(["arch", "arch", "backdrop"]), config)).toBe(true);
  });

  it("identical files count as one setup even when tagged differently", () => {
    const same = [
      { id: "a", sha256: "x", setup: "arch" },
      { id: "b", sha256: "x", setup: "backdrop" },
      { id: "c", sha256: "x", setup: "table" },
    ];
    expect(photosShowRange(same, config)).toBe(false);
  });

  it("bakers get the permit question; return-gift makers get theirs; others don't", () => {
    expect(nextVendorStep(readyForTerms({ categories: ["cakes"] }), config).id).toBe("8a");
    expect(nextVendorStep(readyForTerms({ categories: ["cakes"], bakerPermit: "cfo_class_a" }), config)).toMatchObject({ id: "8a", variant: "permit_photo" });
    expect(nextVendorStep(readyForTerms({ categories: ["cakes"], bakerPermit: "none", categoryAnswers: { cake_delivery: { delivers_to_venue: false } } }), config).id).toBe("9");
    expect(
      nextVendorStep(readyForTerms({ categories: ["cakes"], bakerPermit: "cfo_class_b", documents: [{ kind: "cfo_class_b" }], categoryAnswers: { cake_delivery: { delivers_to_venue: false } } }), config).id,
    ).toBe("9");
    expect(nextVendorStep(readyForTerms({ categories: ["return_gifts"] }), config)).toMatchObject({ id: "8b", variant: "return_gift" });
    // Safety asks follow what they've done, not just the area.
    expect(nextVendorStep(readyForTerms({ categories: ["activities"], specialties: { activities: ["face_painting"] }, activityAges: { face_painting: null } }), config)).toMatchObject({ id: "8b", variant: "cosmetic_grade" });
    expect(nextVendorStep(readyForTerms({ categories: ["activities"], specialties: { activities: ["slime"] }, activityAges: { slime: null } }), config)).toMatchObject({ id: "8b", variant: "borax_free" });
    expect(nextVendorStep(readyForTerms({ categories: ["activities"], specialties: { activities: ["magic"] }, activityAges: { magic: null } }), config).id).toBe("9");
    const rd = { rental_details: RENTAL_DETAILS };
    expect(nextVendorStep(readyForTerms({ categories: ["rentals"] }), config)).toMatchObject({ id: "8b", variant: "rental_details" });
    expect(nextVendorStep(readyForTerms({ categories: ["rentals"], categoryAnswers: rd }), config)).toMatchObject({ id: "8b", variant: "jumpers" });
    expect(nextVendorStep(readyForTerms({ categories: ["rentals"], categoryAnswers: { ...rd, rents_jumpers: true } }), config)).toMatchObject({ id: "8b", variant: "insurance" });
    // Bounce houses ticked at step 1b answer the jumper question; tables and chairs alone are never asked about insurance.
    expect(nextVendorStep(readyForTerms({ categories: ["rentals"], categoryAnswers: rd, specialties: { rentals: ["bounce_houses"] } }), config)).toMatchObject({ id: "8b", variant: "insurance" });
    expect(nextVendorStep(readyForTerms({ categories: ["rentals"], categoryAnswers: rd, specialties: { rentals: ["tables_chairs"] } }), config).id).toBe("9");
  });
});

describe("Vendor P0 (business-rules §7) and Submit", () => {
  it("nothing is missing for a complete profile once terms are accepted", () => {
    expect(missingBeforeTerms(readyForTerms(), config)).toEqual([]);
    expect(missingBeforeSubmit(readyForTerms({ termsAccepted: true }), config)).toEqual([]);
  });

  it.each<[string, Partial<VendorProfile>]>([
    ["legal_name", { legalName: null }],
    ["display_name", { displayName: null }],
    ["phone_verified", { phone: null, phoneVerified: false }],
    ["email_verified", { emailVerified: false }],
    ["home_zip", { homeZip: null }],
    ["service_area", { serviceArea: null }],
    ["one_priced_service", { packages: [{ ...confirmedPackage, confirmed: false }] }],
    ["work_proof", { photos: photos(["arch", "backdrop"]), links: [], hasLink: false }],
    ["age_confirmed", { ageConfirmed: false }],
    ["job_alerts", { contactChannel: null }],
  ])("Submit stays off without %s, and Mia names it", (item, over) => {
    const p = readyForTerms({ termsAccepted: true, ...over });
    expect(missingBeforeSubmit(p, config)[0]).toBe(item);
    expect(nextMissingLabel(p, config)).toBeTruthy();
  });

  it("terms must be accepted before Submit", () => {
    expect(missingBeforeSubmit(readyForTerms(), config)).toEqual(["terms_accepted"]);
  });

  it("bakers need a permit answer (and its photo unless none)", () => {
    expect(missingBeforeTerms(readyForTerms({ categories: ["cakes"] }), config)).toContain("baker_permit");
    expect(missingBeforeTerms(readyForTerms({ categories: ["cakes"], bakerPermit: "none" }), config)).toEqual(["cake_delivery"]);
    expect(missingBeforeTerms(readyForTerms({ categories: ["cakes"], bakerPermit: "none", categoryAnswers: { cake_delivery: { delivers_to_venue: false } } }), config)).toEqual([]);
  });

  describe("rental details and jumper insurance (step 8b, founder 2026-12-20)", () => {
    const renter = (categoryAnswers: Record<string, unknown> = {}, rentals = ["bounce_houses"]) =>
      readyForTerms({ categories: ["rentals"], specialties: { rentals }, categoryAnswers });

    it("rentals pros are asked about delivery, setup, a generator and hours before Submit", () => {
      const step = nextVendorStep(renter(), config);
      expect(step).toMatchObject({ id: "8b", variant: "rental_details" });
      expect(step.question).toMatch(/delivery, setup, a generator for outdoor parties, and how long a rental covers/);
      expect(missingBeforeTerms({ ...renter(), termsAccepted: true }, config)).toContain("rental_details");
    });

    it.each([
      ["all included, whole day", {}, true],
      ["fees given (0 counts as free)", { delivery: "fee", delivery_fee_cents: 0, setup: "fee", setup_fee_cents: 5000, generator: "fee", generator_fee_cents: 7500 }, true],
      ["pickup only, drop-off, no generator, 4 hours + $40/extra hour", { delivery: "pickup_only", setup: "drop_off", generator: "none", hours_included: 4, extra_hour_cents: 4000 }, true],
      ["delivery fee missing", { delivery: "fee" }, false],
      ["setup fee missing", { setup: "fee" }, false],
      ["generator fee missing", { generator: "fee" }, false],
      ["0 hours", { hours_included: 0 }, false],
      ["half cents", { delivery: "fee", delivery_fee_cents: 10.5 }, false],
      ["unknown key", { insurance: true }, false],
    ])("%s → valid %s", (_n, change, ok) => {
      expect(checkVendorField("rental_details", { ...RENTAL_DETAILS, ...change }).ok).toBe(ok);
    });

    it("insurance is asked of jumper renters only, and never required: yes or no both move on", () => {
      const rd = { rental_details: RENTAL_DETAILS };
      expect(nextVendorStep(renter(rd), config)).toMatchObject({ id: "8b", variant: "insurance", fields: ["has_jumper_insurance"] });
      expect(nextVendorStep(renter(rd), config).question).toMatch(/not required/);
      expect(nextVendorStep(renter({ ...rd, has_jumper_insurance: false }), config).id).toBe("9");
      expect(nextVendorStep(renter({ ...rd, has_jumper_insurance: true }), config).id).toBe("9");
      expect(missingBeforeTerms({ ...renter({ ...rd, has_jumper_insurance: false }), termsAccepted: true }, config)).toEqual([]);
      expect(nextVendorStep(renter(rd, ["tables_chairs", "tents"]), config).id).toBe("9");
    });

    it("the founder's review report notes the details and insurance, with no flag for 'no insurance'", () => {
      const docs = (a: Record<string, unknown>, documents: { kind: string }[] = []) =>
        runPrevetting({ ...renter(a), documents, termsAccepted: true } as never, config).checks.find((c) => c.name === "documents")!;
      const r = docs({ rental_details: { ...RENTAL_DETAILS, delivery: "fee", delivery_fee_cents: 3000, hours_included: 4, extra_hour_cents: 4000 }, has_jumper_insurance: false });
      expect(r.evidence).toContain("Rentals: delivery $30, setup included, generator included, covers 4 hours, $40 per extra hour");
      expect(r.evidence).toContain("No jumper liability insurance");
      expect(r.result).toBe("pass");
      expect(docs({ rental_details: RENTAL_DETAILS, has_jumper_insurance: true }).evidence).toContain("no certificate yet");
      expect(docs({ rental_details: RENTAL_DETAILS, has_jumper_insurance: true }, [{ kind: "insurance" }]).evidence).toContain("certificate on file");
    });
  });

  describe("cake delivery (step 8b, founder 2026-12-15)", () => {
    const baker = (cake_delivery?: Record<string, unknown>) =>
      readyForTerms({ categories: ["cakes"], city: "Fremont", bakerPermit: "none", ...(cake_delivery ? { categoryAnswers: { cake_delivery } } : {}) });

    it("after the permit, bakers are asked if they deliver to the venue, with MastiPop's fees from config", () => {
      const step = nextVendorStep(baker(), config);
      expect(step).toMatchObject({ id: "8b", variant: "cake_delivery", suggestCents: { same_city: 1000, bay_area: 2000 } });
      expect(step.question).toContain("MastiPop prefers it");
      expect(step.question).toContain("$10 in Fremont and $20 to other Bay Area cities");
      expect(config.cake).toMatchObject({ delivery_recommended_same_city_cents: 1000, delivery_recommended_bay_area_cents: 2000 });
    });

    it.each([
      ["pickup only", { delivers_to_venue: false }, "9"],
      ["delivers with both fees", { delivers_to_venue: true, same_city_fee_cents: 1000, bay_area_fee_cents: 2000 }, "9"],
      ["free delivery counts", { delivers_to_venue: true, same_city_fee_cents: 0, bay_area_fee_cents: 0 }, "9"],
      ["delivers but no fees yet", { delivers_to_venue: true }, "8b"],
    ])("%s → step %s", (_n, answer, id) => {
      expect(nextVendorStep(baker(answer), config).id).toBe(id);
    });

    it("the saved answer needs both fees when they deliver; money in cents", () => {
      expect(checkVendorField("cake_delivery", { delivers_to_venue: false }).ok).toBe(true);
      expect(checkVendorField("cake_delivery", { delivers_to_venue: true, same_city_fee_cents: 1500, bay_area_fee_cents: 2500 }).ok).toBe(true);
      expect(checkVendorField("cake_delivery", { delivers_to_venue: true, same_city_fee_cents: 1000 })).toMatchObject({ ok: false, reason: expect.stringMatching(/Put 0 if it's free/) });
      expect(checkVendorField("cake_delivery", { delivers_to_venue: true, same_city_fee_cents: 10.5, bay_area_fee_cents: 2000 }).ok).toBe(false);
      expect(checkVendorField("cake_delivery", { delivers_to_venue: "yes" }).ok).toBe(false);
    });

    it("non-bakers are never asked", () => {
      expect(nextVendorStep(readyForTerms({ categories: ["decor"] }), config).id).toBe("9");
    });

    it("the founder's review report notes the answer", () => {
      const docs = (a: Record<string, unknown>) => runPrevetting({ ...baker(a), termsAccepted: true }, config).checks.find((c) => c.name === "documents")!.evidence;
      expect(docs({ delivers_to_venue: true, same_city_fee_cents: 1000, bay_area_fee_cents: 2000 })).toContain("Delivers cake to the venue: $10 in Fremont, $20 elsewhere in the Bay Area");
      expect(docs({ delivers_to_venue: false })).toContain("Cake pickup only");
    });
  });

  it("return-gift makers must give minimum order, lead time and venue delivery before Submit", () => {
    const rg = readyForTerms({ categories: ["return_gifts"] });
    expect(missingBeforeTerms(rg, config)).toContain("return_gift_details");
    const done = readyForTerms({ categories: ["return_gifts"], categoryAnswers: { return_gift: { min_qty: 10, lead_days: 7, delivers_to_venue: false } } });
    expect(missingBeforeTerms(done, config)).toEqual([]);
  });
});

describe("the onboarding state machine (data-model.md) with the P0 guard", () => {
  it("I agree moves to TERMS_ACCEPTED only when P0 is complete", () => {
    expect(checkTransition("vendor_onboarding", "PROFILE_DRAFT", "TERMS_ACCEPTED", { actor: "vendor", p0Missing: [] })).toEqual({ ok: true });
    expect(checkTransition("vendor_onboarding", "PROFILE_DRAFT", "TERMS_ACCEPTED", { actor: "vendor", p0Missing: ["legal_name"] })).toEqual({ ok: false, reason: "p0_incomplete:legal_name" });
  });
  it("Mia can't tap I agree for the vendor", () => {
    expect(checkTransition("vendor_onboarding", "PROFILE_DRAFT", "TERMS_ACCEPTED", { actor: "mia", p0Missing: [] }).ok).toBe(false);
  });
  it("pre-vetted goes to review only on pass or review, and back to draft on not yet", () => {
    expect(checkTransition("vendor_onboarding", "PRE_VETTED", "IN_REVIEW", { actor: "system", prevetting: "review" }).ok).toBe(true);
    expect(checkTransition("vendor_onboarding", "PRE_VETTED", "IN_REVIEW", { actor: "system", prevetting: "not_yet" }).ok).toBe(false);
    expect(checkTransition("vendor_onboarding", "PRE_VETTED", "PROFILE_DRAFT", { actor: "system", prevetting: "not_yet" }).ok).toBe(true);
    expect(checkTransition("vendor_onboarding", "PRE_VETTED", "PROFILE_DRAFT", { actor: "system", prevetting: "pass" }).ok).toBe(false);
  });
  it("Mia never approves", () => {
    for (const actor of ["mia", "system", "vendor"] as const) expect(checkTransition("vendor_onboarding", "IN_REVIEW", "APPROVED", { actor }).ok).toBe(false);
  });
});

describe("rate card: the four price rules (business-rules §1.3)", () => {
  it.each([
    [{ name: "Garland", priceRule: "flat", baseCents: 32000 }, "$320 flat"],
    [{ name: "Big arch", priceRule: "flat", baseCents: 35000, capKids: 15 }, "$350 flat, up to 15 kids"],
    [{ name: "Workshop", priceRule: "tiered", baseCents: 52500, capKids: 15, extraPerKidCents: 1500 }, "$525 up to 15 kids, then $15 per extra kid"],
    [{ name: "Gift bags", priceRule: "per_head", rateCents: 600 }, "$6 per kid"],
    [{ name: "Magic show", priceRule: "hourly", rateCents: 12000, minHours: 1.5 }, "$120 an hour, 1.5 hour minimum"],
  ] as const)("%o reads as %s", (pkg, text) => {
    expect(checkPackage(pkg)).toMatchObject({ ok: true });
    expect(describePrice(pkg)).toBe(text);
  });

  it.each([
    ["P6 tiered, 18 kids", { name: "x", priceRule: "tiered", baseCents: 52500, capKids: 15, extraPerKidCents: 1500 }, { kids: 18 }, 57000],
    ["P7 hourly, 1 h asked", { name: "x", priceRule: "hourly", rateCents: 12000, minHours: 1.5 }, { hours: 1 }, 18000],
    ["P8 per head, 14 kids", { name: "x", priceRule: "per_head", rateCents: 600 }, { kids: 14 }, 8400],
  ] as const)("%s", (_, pkg, ask, cents) => {
    expect(examplePriceCents(pkg, ask)).toBe(cents);
  });

  it.each([
    [{ name: "x", priceRule: "flat" }, /price/i],
    [{ name: "x", priceRule: "tiered", baseCents: 50000 }, /how many kids/i],
    [{ name: "x", priceRule: "per_head" }, /per kid/i],
    [{ name: "x", priceRule: "hourly", rateCents: 12000 }, /minimum/i],
    [{ name: "", priceRule: "flat", baseCents: 100 }, /name/i],
    [{ name: "x", priceRule: "flat", baseCents: -5 }, /price/i],
    [{ name: "x", priceRule: "flat", baseCents: 12.5 }, /price/i],
  ] as const)("rejects %o with a reason Mia can say", (pkg, reason) => {
    const r = checkPackage(pkg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(reason);
  });

  it("a price given in chat is the vendor's public price, so the quote guard is clear", () => {
    expect(publicPriceCents({ name: "x", priceRule: "flat", baseCents: 32000 })).toBe(32000);
    expect(publicPriceCents({ name: "x", priceRule: "hourly", rateCents: 12000, minHours: 2 })).toBe(12000);
  });
});

describe("categories, launch area, links", () => {
  it("every chip maps to a data-model category", () => {
    expect(categoryOf("activities")).toEqual({ category: "activity", subtype: "activities" });
    expect(categoryOf("cakes")).toEqual({ category: "cake", subtype: "cakes" });
  });

  it.each([
    ["94538", true],
    ["94539", true],
    ["95035", true],
    ["95123", true],
    ["94086", true],
    ["94301", true],
    // The whole Bay Area (Nov 20): San Francisco, Oakland, Berkeley, the Peninsula, Marin, Santa Rosa.
    ["94103", true],
    ["94612", true],
    ["94704", true],
    ["94402", true],
    ["94941", true],
    ["95404", true],
    ["90210", false],
    ["95814", false],
  ])("ZIP %s in the launch area: %s", (zip, inside) => {
    expect(inLaunchArea(zip, config)).toBe(inside);
  });

  it.each([
    ["@petalandpop", { kind: "instagram", url: "https://www.instagram.com/petalandpop" }],
    ["instagram.com/petalandpop/", { kind: "instagram", url: "https://www.instagram.com/petalandpop" }],
    ["https://www.facebook.com/PetalAndPop", { kind: "facebook", url: "https://www.facebook.com/PetalAndPop" }],
    ["petalandpop.com", { kind: "website", url: "https://petalandpop.com" }],
    ["see https://petalandpop.com/prices thanks", { kind: "website", url: "https://petalandpop.com/prices" }],
    ["balloon decor", null],
    ["I do balloons @ parties", null],
  ])("%s → %o", (text, expected) => {
    expect(detectSource(text)).toEqual(expected);
  });
});

describe("pre-vetting (business-rules §9): pass · flag · fail with evidence; never approves", () => {
  it("a complete chat profile goes to review: quality and found-elsewhere are founder checks in the alpha", () => {
    const r = runPrevetting(readyForTerms({ termsAccepted: true }), config);
    expect(r.overall).toBe("review");
    for (const c of r.checks) expect(c.evidence.length).toBeGreaterThan(0);
    expect(r.checks.find((c) => c.name === "priced_service")?.result).toBe("pass");
    expect(r.checks.find((c) => c.name === "launch_area")?.result).toBe("pass");
    expect(r.checks.find((c) => c.name === "quality")?.result).toBe("flag");
  });
  it("the founder's first check is that the page they shared is theirs; the report says what to compare", () => {
    const link = (url: string) => [{ kind: "instagram", url, ownerChecked: false }];
    const first = (over: Partial<VendorProfile>) => runPrevetting(readyForTerms({ termsAccepted: true, ...over }), config).checks[0];
    // Handle looks like their business name.
    expect(first({ links: link("https://www.instagram.com/example.balloons") })).toMatchObject({
      name: "page_owner",
      result: "flag",
      evidence: expect.stringMatching(/Open https:\/\/www\.instagram\.com\/example\.balloons.*Meena Rao, Example Balloons.*looks like the name they gave/),
    });
    // Handle that doesn't look like them: ask about it.
    expect(first({ links: link("https://www.instagram.com/partyqueen_sf") }).evidence).toMatch(/doesn't look like the name they gave/);
    // Confirmed by the founder.
    expect(first({ links: [{ kind: "instagram", url: "https://www.instagram.com/example.balloons", ownerChecked: true }] })).toMatchObject({ result: "pass" });
    // No page at all: their photos are the evidence, and the founder checks the person.
    expect(first({ links: [] })).toMatchObject({ result: "flag", evidence: expect.stringMatching(/No Instagram, Facebook page or website/) });
  });

  it.each([
    ["https://www.instagram.com/example.balloons", ["Meena Rao", "Example Balloons"], true],
    ["https://www.instagram.com/meenarao.events", ["Meena Rao", null], true],
    ["https://www.facebook.com/PetalAndPopDecor", ["Meena Rao", "Petal & Pop"], true],
    ["https://petalandpop.com", ["Meena", "Petal and Pop"], true],
    ["https://www.instagram.com/partyqueen_sf", ["Meena Rao", "Example Balloons"], false],
    ["https://www.instagram.com/ra", ["Ra", null], false],
  ])("handle %s vs %j looks like theirs: %s", (url, names, match) => {
    expect(handleLooksLike(url, names)).toBe(match);
  });

  it("no priced service fails", () => {
    expect(runPrevetting(readyForTerms({ termsAccepted: true, packages: [] }), config).overall).toBe("not_yet");
  });
  it("a baker with no permit is flagged (no cake jobs), not failed", () => {
    const r = runPrevetting(readyForTerms({ termsAccepted: true, categories: ["cakes"], bakerPermit: "none" }), config);
    expect(r.checks.find((c) => c.name === "documents")).toMatchObject({ result: "flag", evidence: expect.stringMatching(/no cake jobs/i) });
  });
});

describe("terms in plain words, numbers from config", () => {
  it("states the commission, the payout schedule, the reply time and no direct deals", () => {
    const t = termsSummary(config);
    expect(t.join(" ")).toContain(`${config.commission.vendor_pct}%`);
    expect(t.join(" ")).toContain(`${config.vendor_payouts.first_pct_of_price}%`);
    expect(t.join(" ")).toContain(`${config.vendor_payouts.final_pct_of_price}%`);
    expect(t.join(" ")).toContain(`${config.timers.vendor_reply_window_daytime_minutes / 60} daytime hours`);
    expect(t.join(" ")).toMatch(/direct deals/i);
  });

  it("every new pro pays 10%: no founding-pro line now the offer is closed (2026-12-07)", () => {
    expect(termsSummary(config).join(" ")).not.toMatch(/Founding|\b0% of your price/);
  });

  it("names the founding-pro offer, and the feedback it asks for, if it's ever switched back on", () => {
    const t = termsSummary({ ...config, founding_pros: { ...config.founding_pros, enabled: true } }).join(" ");
    expect(t).toContain("Founding pros: if you're one of the first 10 pros we approve, MastiPop keeps 0% of your price for your first 12 months, then 10%.");
    expect(t).toMatch(/honest feedback/);
      });
});

describe("makeup and hair pros (decisions 2026-12-07): clients come to their place", () => {
  const studio = (over: Partial<VendorProfile> = {}) =>
    readyForTerms({
      ...openingAnswered(["makeup", "hair"]),
      categories: ["makeup", "hair"],
      packages: [{ id: "m1", category: "makeup", name: "Party makeup", priceRule: "per_head" as const, rateCents: 6000, publicPriceCents: 6000, confirmed: true }],
      travelFeeRule: null,
      studioAddress: "12 Lotus Ct, Fremont, CA 94538",
      ...over,
    });

  it("offers Party makeup and Party hair styling as areas of expertise, priced per person, as a package or hourly", () => {
    expect(VENDOR_CHIPS.filter((c) => isStudioArea(c.id)).map((c) => c.label)).toEqual(["Party makeup", "Party hair styling"]);
    for (const area of ["makeup", "hair"]) {
      expect(pricingFor(area).rules).toEqual(["per_head", "flat", "hourly"]);
      expect(pricingFor(area).ruleLabels.per_head).toBe("Price per person");
      expect(pricingFor(area).question).toMatch(/come to your place/);
    }
    expect(describePrice({ priceRule: "per_head", rateCents: 6000 } as never, "makeup")).toBe("$60 per person");
    expect(describePrice({ priceRule: "per_head", rateCents: 1500 } as never, "activities")).toBe("$15 per kid");
  });

  it("a makeup and hair pro is never asked for a travel fee", () => {
    expect(nextVendorStep(studio(), config).id).not.toBe("6b");
    expect(nextVendorStep(studio({ serviceArea: null }), config)).toMatchObject({ id: "7", question: expect.stringMatching(/clients usually come from/) });
  });

  it("asks where clients come to them, after the area step, and says it's shared only after booking", () => {
    const s = nextVendorStep(studio({ studioAddress: null }), config);
    expect(s).toMatchObject({ id: "7s", widget: "studio_address", fields: ["studio_address"] });
    expect(s.question).toMatch(/only share it with a client after they book/);
    expect(stageFor("7s")).toMatchObject({ title: "Where and when" });
  });

  it("a decorator who also does makeup still gets the travel fee for decor, and the address for makeup", () => {
    const mixed = readyForTerms({ ...openingAnswered(["makeup"]), categories: ["decor", "makeup"], travelFeeRule: null });
    expect(nextVendorStep(mixed, config).id).toBe("6b");
    expect(nextVendorStep({ ...mixed, travelFeeRule: { free_cities: ["Fremont"] } }, config).id).toBe("7s");
  });

  it("a pro with no makeup or hair is never asked for an address", () => {
    expect(nextVendorStep(readyForTerms({ legalName: null }), config).id).toBe("8");
  });
});
