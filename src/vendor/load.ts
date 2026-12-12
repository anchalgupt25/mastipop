// Reads a vendor's onboarding draft into a VendorProfile. Works inside a transaction too, so
// transition() can check P0 from the rows themselves (callers can't claim it).
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "@/db";
import { portfolioItems, vendorDocuments, vendorPackages, vendorServices, vendorSources, vendors } from "@/db/schema";
import type { PackageView, VendorProfile } from "./profile";
import { VENDOR_CHIPS } from "./categories";
import { fromStored } from "./activity-ages";
import { fromVenueNeeds } from "./kids-seating";

export type Reader = Pick<Database, "select">;

const chipFor = (category: string, subtype: string | null) =>
  VENDOR_CHIPS.find((c) => c.category === category && c.subtype === (subtype ?? c.subtype))?.id ?? category;

export async function loadProfile(db: Reader, vendorId: string): Promise<VendorProfile> {
  const [v] = await db.select().from(vendors).where(eq(vendors.id, vendorId));
  if (!v) throw new Error(`vendor ${vendorId} not found`);

  const services = await db.select().from(vendorServices).where(eq(vendorServices.vendorId, vendorId));
  const pkgs = services.length
    ? await db
        .select({ p: vendorPackages, category: vendorServices.category, subtype: vendorServices.subtype })
        .from(vendorPackages)
        .innerJoin(vendorServices, eq(vendorPackages.serviceId, vendorServices.id))
        .where(eq(vendorServices.vendorId, vendorId))
        .orderBy(asc(vendorPackages.createdAt))
    : [];
  const photos = await db
    .select({ id: portfolioItems.id, sha256: portfolioItems.sha256, tags: portfolioItems.tags, qualityScore: portfolioItems.qualityScore, needsCheckAt: portfolioItems.needsCheckAt })
    .from(portfolioItems)
    .where(and(eq(portfolioItems.vendorId, vendorId), isNull(portfolioItems.removedAt)))
    .orderBy(asc(portfolioItems.createdAt));
  const docs = await db.select({ kind: vendorDocuments.kind }).from(vendorDocuments).where(eq(vendorDocuments.vendorId, vendorId));
  const links = await db
    .select({ kind: vendorSources.kind, url: vendorSources.urlOrFile, ownerCheckedAt: vendorSources.ownerCheckedAt })
    .from(vendorSources)
    .where(eq(vendorSources.vendorId, vendorId));

  const packages: PackageView[] = pkgs.map(({ p, category, subtype }) => ({
    id: p.id,
    category: chipFor(category, subtype),
    name: p.name,
    tier: p.tier,
    includes: p.includes,
    priceRule: p.priceRule,
    baseCents: p.baseCents,
    capKids: p.capKids,
    extraPerKidCents: p.extraPerKidCents,
    rateCents: p.rateCents,
    minHours: p.minHours,
    extras: p.extras,
    themeable: p.themeable,
    leadTimeDays: p.leadTimeDays,
    publicPriceCents: p.publicPriceCents,
    seatingExtraCents: p.seatingExtraCents,
    confirmed: !!p.confirmedAt,
  }));

  return {
    id: v.id,
    state: v.onboardingState,
    version: v.version,
    experience: v.experience,
    story: v.story,
    motivations: v.motivations,
    categories: v.categories,
    categoriesConfirmed: v.onboardingFlags.categories_ok === true,
    specialtiesConfirmed: Object.keys(v.onboardingFlags).filter((k) => k.startsWith("specialties_ok:") && v.onboardingFlags[k] === true).map((k) => k.slice("specialties_ok:".length)),
    wantToTry: Object.fromEntries(services.filter((s) => s.wantToTry?.length).map((s) => [chipFor(s.category, s.subtype), s.wantToTry!])),
    eventsDone: v.eventsDone,
    activityAges: fromStored(services.find((s) => s.category === "activity")?.activityAges),
    kidsSeating: fromVenueNeeds(services.find((s) => s.category === "activity")?.venueNeeds),
    specialties: Object.fromEntries(services.filter((s) => s.specialties !== null).map((s) => [chipFor(s.category, s.subtype), s.specialties!])),
    sourceChoice: v.sourceChoice,
    hasLink: links.some((l) => ["instagram", "facebook", "website"].includes(l.kind)),
    noSocial: v.onboardingFlags.no_social === true,
    noWebsite: v.onboardingFlags.no_website === true,
    ratecard: links.some((l) => l.kind === "ratecard" && l.url)
      ? "uploaded"
      : v.onboardingFlags.prices_on_website === true
        ? "on_website"
        : v.onboardingFlags.ratecard_together === true
          ? "together"
          : null,
    links: links.filter((l) => ["instagram", "facebook", "website"].includes(l.kind) && l.url).map((l) => ({ kind: l.kind, url: l.url!, ownerChecked: !!l.ownerCheckedAt })),
    contactName: v.contactName,
    businessName: v.businessName,
    displayName: v.displayName,
    legalName: v.legalName,
    zelle: v.zelle,
    city: v.city,
    homeZip: v.homeZip,
    studioAddress: v.studioAddress,
    bio: v.bio,
    phone: v.phone,
    phoneVerified: !!v.phoneVerifiedAt,
    email: v.email,
    emailVerified: !!v.emailVerifiedAt,
    contactEmail: v.contactEmail,
    serviceArea: v.serviceArea ?? null,
    travelFeeRule: v.travelFeeRule ?? null,
    weekends: v.weekends ?? null,
    ageConfirmed: !!v.ageConfirmedAt,
    whatsappOptIn: v.whatsappOptIn,
    contactChannel: v.contactChannel,
    termsAccepted: !!v.termsAcceptedAt,
    bakerPermit: v.bakerPermit,
    documents: docs,
    categoryAnswers: v.categoryAnswers as VendorProfile["categoryAnswers"],
    flags: v.onboardingFlags,
    packages,
    photos: photos.map((ph) => ({ id: ph.id, sha256: ph.sha256, setup: ph.tags?.setup ?? null, ...(ph.needsCheckAt ? { needsCheck: true } : {}), ...(ph.qualityScore ? { qualityScore: ph.qualityScore } : {}) })),
    waitlisted: !!v.waitlistedAt,
    submitted: !!v.submittedAt,
  };
}

/** A sign-up nobody has answered yet: the first screen of /pro is drawn from this, so a visit alone
 *  saves nothing (decisions 2026-12-07). Matches a brand-new vendors row. */
export function blankProfile(): VendorProfile {
  return {
    id: "",
    state: "STARTED",
    version: 0,
    experience: null,
    story: null,
    motivations: [],
    categories: [],
    categoriesConfirmed: false,
    specialtiesConfirmed: [],
    wantToTry: {},
    activityAges: {},
    kidsSeating: null,
    eventsDone: null,
    specialties: {},
    sourceChoice: null,
    hasLink: false,
    noSocial: false,
    noWebsite: false,
    ratecard: null,
    links: [],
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
    categoryAnswers: {} as VendorProfile["categoryAnswers"],
    flags: {},
    packages: [],
    photos: [],
    waitlisted: false,
    submitted: false,
  };
}
