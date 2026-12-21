// Flow 05 against the local database: the "I'll just tell you" path completes P0 by conversation
// alone, transition() guards "I agree", resume asks only the next item, one reminder with a fake clock.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { config } from "@/config";
import { funnelEvents, opsFlags, prevettingReports, scheduledJobs, transitions, vendorPackages, vendorServices, vendorSources, vendors } from "@/db/schema";
import { processDueJobs } from "@/jobs";
import { FakeModelProvider, MemoryModelLog } from "@/mia";
import { transition, InvalidTransitionError } from "@/state/transition";
import { FakeClock } from "@/time";
import { MemoryMediaStore } from "@/vendor/media";
import { SPECIALTIES } from "@/vendor/categories";
import { runPrevetting } from "@/vendor/prevetting";
import {
  addDocument,
  addPriceList,
  addPhoto,
  agreeTerms,
  chooseSource,
  confirmPackage,
  confirmSpecialties,
  saveActivityAges,
  setKidsSeating,
  confirmTicks,
  createVendor,
  getOnboarding,
  markVerified,
  saveWorkLinks,
  answerWorkStep,
  savePhone,
  saveZelle,
  saveVendorField,
  savePackage,
  setFlag,
  submitForReview,
} from "@/vendor/onboarding";
import { REMINDER_JOB, reminderHandler } from "@/vendor/reminder";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

let n = 0;
const phone = () => `+1555${String(Date.now()).slice(-5)}${String(n++).padStart(2, "0")}`;
const jpeg = (seed: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 64 }, (_, i) => (seed * 31 + i) % 256)]);
const pdf = () => new TextEncoder().encode("%PDF-1.4 permit");

function setup(setups: string[] = ["balloon arch", "backdrop", "table styling", "outdoor arch"]) {
  const clock = new FakeClock(new Date("2026-11-18T18:00:00Z"));
  const model = new FakeModelProvider({ "photo.tag": setups.map((s) => ({ text: JSON.stringify({ setup: s, place: "indoor" }) })) });
  const deps = { db, clock, config, media: new MemoryMediaStore(), model: { provider: model, log: new MemoryModelLog() } };
  return { deps, clock };
}

/** Steps 0 to 1c: their story, what matters, their areas (tapped), what they've done in each, and their events. */
async function opening(deps: ReturnType<typeof setup>["deps"], id: string, categories: string[], done: Record<string, string[]> = {}) {
  await saveVendorField(deps, id, "experience", "3_10");
  await saveVendorField(deps, id, "contact_email", `pro${Date.now()}${n++}@example.com`);
  await saveVendorField(deps, id, "story", "Balloon garlands and backdrops for first birthdays, mostly in Fremont.");
  await saveVendorField(deps, id, "motivations", ["more_bookings", "less_back_and_forth"]);
  await saveVendorField(deps, id, "categories", categories);
  await setFlag(deps, id, "categories_ok");
  for (const c of categories) if (SPECIALTIES[c]) await confirmSpecialties(deps, id, c, done[c] ?? []);
  // Step 1d: ages for each activity they run.
  for (const a of done.activities ?? []) expect((await saveActivityAges(deps, id, a, { safeMin: 3, bestMin: 4, bestMax: 9 })).ok).toBe(true);
  // Step 1t: kids' tables and chairs, once for activities.
  if (categories.includes("activities")) expect((await setKidsSeating(deps, id, { brings: false })).ok).toBe(true);
  await saveVendorField(deps, id, "events_done", ["kids_birthdays", "baby_showers"]);
}

/** Step 2 done: an Instagram page, no website, prices made together. */
async function workOnline(deps: ReturnType<typeof setup>["deps"], id: string) {
  expect((await saveWorkLinks(deps, id, { instagram: "@example.balloons" })).ok).toBe(true);
  await answerWorkStep(deps, id, "no_website");
  await answerWorkStep(deps, id, "ratecard_together");
}

/** A decorator like the first pilot vendor, all by chat: four flat packages, free inside Fremont, $20 outside. */
async function throughPrices(deps: ReturnType<typeof setup>["deps"], opts: { categories?: string[]; photos?: number } = {}) {
  const id = await createVendor(deps);
  await opening(deps, id, opts.categories ?? ["decor", "activities"]);
  await workOnline(deps, id);
  await saveVendorField(deps, id, "contact_name", "Meena Rao");
  await saveVendorField(deps, id, "business_name", "Example Balloons");
  await saveVendorField(deps, id, "city", "Fremont");
  await saveVendorField(deps, id, "home_zip", "94538");
  await markVerified(deps, id, "sms", phone());
  await markVerified(deps, id, "email", `v${Date.now()}${n++}@example.com`);
  await setFlag(deps, id, "profile_ok");
  for (let i = 0; i < (opts.photos ?? 3); i++) await addPhoto(deps, id, { bytes: jpeg(i + 1), ownWork: true });
  const chip = (opts.categories ?? ["decor"])[0];
  for (const [name, price] of [["Classic", 32000], ["Garden", 38000], ["Grand", 45000], ["Royal", 50400]] as const) {
    const r = await savePackage(deps, id, { category: chip, name, priceRule: "flat", baseCents: price });
    expect(r.ok, r.ok ? "" : r.reason).toBe(true);
    await confirmPackage(deps, id, r.packageId!);
  }
  await setFlag(deps, id, "prices_done");
  return id;
}

async function throughTicks(deps: ReturnType<typeof setup>["deps"], id: string) {
  await saveVendorField(deps, id, "travel_fee_rule", { free_cities: ["Fremont"], fee_outside_cents: 2000 });
  await saveVendorField(deps, id, "service_area", { cities: ["Fremont", "Milpitas", "San Jose"] });
  await saveVendorField(deps, id, "weekends", { sat: true, sun: true });
  await saveVendorField(deps, id, "legal_name", "Meena Rao");
  await markVerified(deps, id, "email", `v${Date.now()}${n++}@example.com`);
  await confirmTicks(deps, id, { age: true, channel: "sms" });
  await saveZelle(deps, id, { same: true });
}

describe("their work online (step 2, founder 2026-12-04)", () => {
  const stepOf = async (deps: ReturnType<typeof setup>["deps"], id: string) => (await getOnboarding(deps, id)).step;

  it("Instagram and Facebook, then website, then rate card made together: on to their name", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    expect((await stepOf(deps, id)).id).toBe("2");
    expect(await saveWorkLinks(deps, id, { instagram: "petalandpop", facebook: "facebook.com/petalandpop" })).toMatchObject({ ok: true });
    expect((await stepOf(deps, id)).id).toBe("2w");
    expect(await saveWorkLinks(deps, id, { website: "petalandpop.com" })).toMatchObject({ ok: true });
    expect(await stepOf(deps, id)).toMatchObject({ id: "2r", variant: "has_website" });
    expect(await answerWorkStep(deps, id, "prices_on_website")).toMatchObject({ ok: true });
    expect((await stepOf(deps, id)).id).toBe("2b");
    const kinds = (await db.select({ k: vendorSources.kind, u: vendorSources.urlOrFile }).from(vendorSources).where(eq(vendorSources.vendorId, id))).map((r) => [r.k, r.u]);
    expect(kinds).toEqual(
      expect.arrayContaining([
        ["instagram", "https://www.instagram.com/petalandpop"],
        ["facebook", "https://www.facebook.com/petalandpop"],
        ["website", "https://petalandpop.com"],
      ]),
    );
  });

  it("a link in the wrong box is refused and nothing is saved", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    expect(await saveWorkLinks(deps, id, { instagram: "@ok.handle", facebook: "petalandpop.com" })).toMatchObject({ ok: false, reason: expect.stringMatching(/Facebook page/) });
    expect(await db.select().from(vendorSources).where(eq(vendorSources.vendorId, id))).toHaveLength(0);
  });

  it("no page and no website: on to the rate card (photos come later); prices-on-website needs a website", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    await answerWorkStep(deps, id, "no_social");
    expect(await answerWorkStep(deps, id, "prices_on_website")).toMatchObject({ ok: false });
    await answerWorkStep(deps, id, "no_website");
    expect(await stepOf(deps, id)).toMatchObject({ id: "2r" });
    await answerWorkStep(deps, id, "ratecard_together");
    expect((await stepOf(deps, id)).id).toBe("2b");
  });
});

describe("Mia reads a rentals rate card or flyer into draft prices (founder 2026-12-20)", () => {
  const png = (seed: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, seed]);
  const card = (items: Record<string, unknown>[]) => ({
    text: JSON.stringify({ items: items.map((o) => ({ includes: "", area: "rentals", how: "per_party", min_hours: 0, confident: true, ...o })) }),
  });
  function readingSetup(reads: { text: string }[]) {
    const clock = new FakeClock(new Date("2026-12-20T18:00:00Z"));
    const model = new FakeModelProvider({ "source.extract": reads });
    return { db, clock, config, media: new MemoryMediaStore(), model: { provider: model, log: new MemoryModelLog() } };
  }
  const packagesOf = (id: string) =>
    db
      .select({ name: vendorPackages.name, rule: vendorPackages.priceRule, base: vendorPackages.baseCents, rate: vendorPackages.rateCents, confirmed: vendorPackages.confirmedAt, source: vendorPackages.source })
      .from(vendorPackages)
      .innerJoin(vendorServices, eq(vendorServices.id, vendorPackages.serviceId))
      .where(eq(vendorServices.vendorId, id));

  it("at step 2r a rentals pro's card becomes unconfirmed drafts; at prices they're asked to confirm each", async () => {
    const deps = readingSetup([card([{ name: "13x13 bounce house", price_dollars: 200 }, { name: "Popcorn machine", how: "per_hour", price_dollars: 45, min_hours: 2 }, { name: "Water slide", price_dollars: 300, confident: false }])]);
    const id = await createVendor(deps);
    await opening(deps, id, ["rentals"], { rentals: ["bounce_houses"] });
    await answerWorkStep(deps, id, "no_social");
    await answerWorkStep(deps, id, "no_website");
    const r = await chooseSource(deps, id, { choice: "ratecard", file: { bytes: png(1), name: "flyer.png" } });
    expect(r).toMatchObject({ ok: true, notice: "Saved. I listed 2 items from it. When we get to prices, check each one and tap Confirm. I left out 1 I couldn't read clearly; add it yourself." });
    expect(r.step.id).toBe("2b");
    expect(await packagesOf(id)).toEqual(
      expect.arrayContaining([
        { name: "13x13 bounce house", rule: "flat", base: 20000, rate: null, confirmed: null, source: "ratecard" },
        { name: "Popcorn machine", rule: "hourly", base: null, rate: 4500, confirmed: null, source: "ratecard" },
      ]),
    );
    expect(await packagesOf(id)).toHaveLength(2);
    const [src] = await db.select({ k: vendorSources.kind }).from(vendorSources).where(and(eq(vendorSources.vendorId, id), eq(vendorSources.kind, "ratecard")));
    expect(src).toBeDefined();
    const [ev] = await db.select({ props: funnelEvents.props }).from(funnelEvents).where(and(eq(funnelEvents.sessionId, id), eq(funnelEvents.event, "vonb_ratecard_read")));
    expect(ev.props).toEqual({ count: 2, result: "listed" });
  });

  it("at step 6 a flyer adds more drafts; nothing is confirmed by reading", async () => {
    const deps = readingSetup([card([{ name: "Tent 20x20", price_dollars: 350 }, { name: "Chairs", price_dollars: 2.5 }])]);
    const id = await createVendor(deps);
    await opening(deps, id, ["rentals"], { rentals: ["tents"] });
    const r = await addPriceList(deps, id, { bytes: png(2), name: "list.png" });
    expect(r).toMatchObject({ ok: true, notice: "I listed 2 items from it. Check each price and tap Confirm." });
    expect((await packagesOf(id)).map((p) => [p.name, p.base, p.confirmed])).toEqual(expect.arrayContaining([["Tent 20x20", 35000, null], ["Chairs", 250, null]]));
  });

  it("a decorator's card isn't read (not in config yet): kept for the team, as before", async () => {
    const deps = readingSetup([card([{ name: "Backdrop", area: "decor", price_dollars: 250 }])]);
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    await answerWorkStep(deps, id, "no_social");
    await answerWorkStep(deps, id, "no_website");
    const r = await chooseSource(deps, id, { choice: "ratecard", file: { bytes: png(3), name: "card.png" } });
    expect(r).toMatchObject({ ok: true, notice: "Saved. The MastiPop team will read it; meanwhile, let's keep going." });
    expect(await packagesOf(id)).toHaveLength(0);
    expect((deps.model.provider as FakeModelProvider).calls).toHaveLength(0);
  });

  it("a card with nothing readable says so and saves nothing", async () => {
    const deps = readingSetup([{ text: JSON.stringify({ items: [] }) }]);
    const id = await createVendor(deps);
    await opening(deps, id, ["rentals"], { rentals: ["tables_chairs"] });
    const r = await addPriceList(deps, id, { bytes: png(4), name: "blurry.png" });
    expect(r).toMatchObject({ ok: true, notice: expect.stringMatching(/^I couldn't read prices from that file/) });
    expect(await packagesOf(id)).toHaveLength(0);
  });
});

describe("the page they share (step 2) and the founder's check", () => {
  it("a shared Instagram goes to the top of the review report, with the name to compare, until the founder confirms it", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    await chooseSource(deps, id, { choice: "link", link: "@example.balloons" });
    await saveVendorField(deps, id, "contact_name", "Meena Rao");
    await saveVendorField(deps, id, "business_name", "Example Balloons");
    let p = (await getOnboarding(deps, id)).profile;
    let first = runPrevetting(p, config).checks[0];
    expect(first).toMatchObject({ name: "page_owner", result: "flag" });
    expect(first.evidence).toMatch(/Open https:\/\/www\.instagram\.com\/example\.balloons/);
    expect(first.evidence).toMatch(/looks like the name they gave/);
    // Slice 3's /ops screen records this; here the column is set directly.
    await db.update(vendorSources).set({ ownerCheckedAt: new Date(), ownerCheckedBy: "founder" }).where(eq(vendorSources.vendorId, id));
    p = (await getOnboarding(deps, id)).profile;
    first = runPrevetting(p, config).checks[0];
    expect(first).toMatchObject({ name: "page_owner", result: "pass" });
  });
});

describe("the mobile number with sign-up texts off (pilot)", () => {
  async function atPhone(deps: ReturnType<typeof setup>["deps"]) {
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    await workOnline(deps, id);
    await saveVendorField(deps, id, "contact_name", "Meena Rao");
    await saveVendorField(deps, id, "city", "Fremont");
    await saveVendorField(deps, id, "home_zip", "94538");
    return id;
  }

  it("saves the number as typed, not confirmed, and moves on to the email code", async () => {
    const { deps } = setup();
    const id = await atPhone(deps);
    expect((await getOnboarding(deps, id)).step).toMatchObject({ id: "3", variant: "number_only" });
    const local = phone().slice(2);
    const r = await savePhone(deps, id, `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`);
    expect(r.ok).toBe(true);
    const [v] = await db.select({ phone: vendors.phone, ok: vendors.phoneVerifiedAt, state: vendors.onboardingState }).from(vendors).where(eq(vendors.id, id));
    expect(v).toMatchObject({ phone: `+1${local}`, ok: null, state: "PROFILE_DRAFT" });
    expect((await getOnboarding(deps, id)).step.id).toBe("3e");
  });

  it("a number that isn't a phone number, or is already on another profile, is refused kindly", async () => {
    const { deps } = setup();
    const id = await atPhone(deps);
    expect(await savePhone(deps, id, "12345")).toMatchObject({ ok: false, reason: expect.stringMatching(/10-digit/) });
    const taken = phone();
    const other = await createVendor(deps, { phone: taken });
    expect(other).toBeTruthy();
    expect(await savePhone(deps, id, taken)).toMatchObject({ ok: false, reason: expect.stringMatching(/already on a MastiPop profile/) });
    const [v] = await db.select({ phone: vendors.phone }).from(vendors).where(eq(vendors.id, id));
    expect(v.phone).toBeNull();
  });

  it("a confirmed number can't be swapped here", async () => {
    const { deps } = setup();
    const id = await atPhone(deps);
    await markVerified(deps, id, "sms", phone());
    expect(await savePhone(deps, id, phone())).toMatchObject({ ok: false });
  });
});

describe("Zelle (step 8z)", () => {
  it("same as the mobile saves the mobile; another phone or email is saved as given; nonsense is refused", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const num = phone();
    await savePhone(deps, id, num);
    expect(await saveZelle(deps, id, { same: true })).toMatchObject({ ok: true });
    const zelleOf = async () => (await db.select({ z: vendors.zelle }).from(vendors).where(eq(vendors.id, id)))[0].z;
    expect(await zelleOf()).toBe(num);
    expect(await saveZelle(deps, id, { same: false, other: "Meena.Pay@Example.com" })).toMatchObject({ ok: true });
    expect(await zelleOf()).toBe("meena.pay@example.com");
    expect(await saveZelle(deps, id, { same: false, other: "(408) 555-0142" })).toMatchObject({ ok: true });
    expect(await zelleOf()).toBe("+14085550142");
    expect(await saveZelle(deps, id, { same: false, other: "my bank" })).toMatchObject({ ok: false, reason: expect.stringMatching(/phone number or email/) });
    expect(await zelleOf()).toBe("+14085550142");
  });

  it("same as the mobile needs a mobile on file", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    expect(await saveZelle(deps, id, { same: true })).toMatchObject({ ok: false });
  });
});

describe("the opening (steps 0 to 1b)", () => {
  it("their story starts their bio; what they've done is kept per kind of work, and new kinds need a tap", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    expect((await getOnboarding(deps, id)).step.id).toBe("0");
    await saveVendorField(deps, id, "experience", "10_plus");
    expect((await getOnboarding(deps, id)).step.id).toBe("0e");
    await saveVendorField(deps, id, "contact_email", `story${Date.now()}@example.com`);
    await saveVendorField(deps, id, "story", "I do full venue decor with entrance boards.");
    await saveVendorField(deps, id, "motivations", ["creative_parties", "Working with other South Asian families"]);
    // Mia picked decor from the story; it waits for their tap.
    await saveVendorField(deps, id, "categories", ["decor"]);
    expect((await getOnboarding(deps, id)).step.id).toBe("1");
    expect((await saveVendorField(deps, id, "specialties", { category: "cakes", items: ["eggless"] })).ok).toBe(false);
    await setFlag(deps, id, "categories_ok");
    expect((await getOnboarding(deps, id)).step).toMatchObject({ id: "1b", variant: "decor" });
    // Mia heard these in the story; the list still shows, ticked, until the pro taps Continue.
    await saveVendorField(deps, id, "specialties", { category: "decor", items: ["full_venue", "Mandap-style stage"] });
    expect((await getOnboarding(deps, id)).step).toMatchObject({ id: "1b", variant: "decor" });
    await confirmSpecialties(deps, id, "decor", ["full_venue", "entrance_boards"], ["mandap_stage", "full_venue"]);
    expect((await getOnboarding(deps, id)).step.id).toBe("1c");
    await saveVendorField(deps, id, "events_done", ["kids_birthdays", "indian_festivals", "Eid parties"]);
    const s = await getOnboarding(deps, id);
    expect(s.step.id).toBe("2");
    expect(s.profile.eventsDone).toEqual(["kids_birthdays", "indian_festivals", "Eid parties"]);
    // Something they've already done isn't also "would love to try".
    expect(s.profile.wantToTry).toEqual({ decor: ["mandap_stage"] });
    expect(s.profile.bio).toBe("I do full venue decor with entrance boards.");
    expect(s.profile.motivations).toEqual(["creative_parties", "Working with other South Asian families"]);
    expect(s.profile.specialties).toEqual({ decor: ["full_venue", "entrance_boards", "Mandap-style stage"] });
    expect(s.profile.specialtiesConfirmed).toEqual(["decor"]);
  });
});

describe("the I'll just tell you path", () => {
  it("completes P0 by conversation alone, then terms, Submit and review", async () => {
    const { deps } = setup();
    const id = await throughPrices(deps);
    await throughTicks(deps, id);

    let s = await getOnboarding(deps, id);
    expect(s.step.id).toBe("9");
    expect(s.nextMissing).toBe("your OK to the partner terms");
    expect(s.profile.displayName).toBe("Meena R.");

    // The rate card is stored in the 7a shape: one service, four flat packages, public price = quote.
    const pk = await db
      .select({ name: vendorPackages.name, rule: vendorPackages.priceRule, base: vendorPackages.baseCents, pub: vendorPackages.publicPriceCents })
      .from(vendorPackages)
      .innerJoin(vendorServices, eq(vendorPackages.serviceId, vendorServices.id))
      .where(eq(vendorServices.vendorId, id));
    expect(pk.map((p) => p.base!).sort((a, b) => a - b)).toEqual([32000, 38000, 45000, 50400]);
    expect(pk.every((p) => p.rule === "flat" && p.pub === p.base)).toBe(true);
    const [v] = await db.select({ travel: vendors.travelFeeRule }).from(vendors).where(eq(vendors.id, id));
    expect(v.travel).toEqual({ free_cities: ["Fremont"], fee_outside_cents: 2000 });

    expect((await agreeTerms(deps, id)).ok).toBe(true);
    s = await getOnboarding(deps, id);
    expect(s.profile.state).toBe("TERMS_ACCEPTED");
    expect(s.step.id).toBe("10");

    const sub = await submitForReview(deps, id);
    expect(sub.ok).toBe(true);
    expect(sub.report?.overall).toBe("review");
    expect(sub.profile.state).toBe("IN_REVIEW");
    expect(sub.step.id).toBe("11");

    const log = await db.select({ from: transitions.fromState, to: transitions.toState, actor: transitions.actor }).from(transitions).where(eq(transitions.entityId, id));
    expect(log.map((t) => `${t.from}>${t.to}:${t.actor}`)).toEqual([
      "STARTED>PROFILE_DRAFT:vendor",
      "PROFILE_DRAFT>TERMS_ACCEPTED:vendor",
      "TERMS_ACCEPTED>PRE_VETTED:mia",
      "PRE_VETTED>IN_REVIEW:system",
    ]);
    const [report] = await db.select().from(prevettingReports).where(eq(prevettingReports.vendorId, id));
    expect(report.checks.every((c) => ["pass", "flag", "fail"].includes(c.result) && c.evidence)).toBe(true);
    // The founder's first check: the Instagram page they shared is theirs (a page is required now).
    expect(report.checks[0]).toMatchObject({ name: "page_owner", result: "flag", evidence: expect.stringMatching(/instagram\.com\/example\.balloons.*Meena Rao, Example Balloons/) });
    expect(await db.select().from(opsFlags).where(and(eq(opsFlags.entityId, id), eq(opsFlags.kind, "vendor_review")))).toHaveLength(1);
    const events = await db.select({ e: funnelEvents.event }).from(funnelEvents).where(eq(funnelEvents.sessionId, id));
    expect(events.map((e) => e.e)).toEqual(expect.arrayContaining(["vonb_start", "vonb_source", "vonb_step", "vonb_submit"]));
  });

  it("I agree is rejected by transition() itself while P0 is incomplete", async () => {
    const { deps } = setup();
    const id = await throughPrices(deps);
    const r = await agreeTerms(deps, id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/travel for parties/);
    const [v] = await db.select({ version: vendors.version }).from(vendors).where(eq(vendors.id, id));
    await expect(transition(db, { entity: "vendor", id, to: "TERMS_ACCEPTED", actor: "vendor", expectedVersion: v.version })).rejects.toThrow(InvalidTransitionError);
    await expect(transition(db, { entity: "vendor", id, to: "TERMS_ACCEPTED", actor: "vendor", expectedVersion: v.version })).rejects.toThrow(/p0_incomplete:service_area/);
  });

  it("Submit stays off and names the single next missing item", async () => {
    const { deps } = setup();
    const id = await throughPrices(deps);
    const r = await submitForReview(deps, id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("I still need where you travel for parties.");
    expect(r.nextMissing).toBe("where you travel for parties");
  });

  it("a vendor who quits after step 4 is asked only for the next missing item on return", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["activities"], { activities: ["face_painting"] });
    await workOnline(deps, id);
    await saveVendorField(deps, id, "contact_name", "Asha");
    await saveVendorField(deps, id, "city", "San Jose");
    await saveVendorField(deps, id, "home_zip", "95123");
    await markVerified(deps, id, "sms", phone());
    await markVerified(deps, id, "email", `v${Date.now()}${n++}@example.com`);
    await setFlag(deps, id, "profile_ok");
    // …later, on another visit:
    const back = await getOnboarding(deps, id);
    expect(back.step.id).toBe("5");
    expect(back.step.question).toMatch(/photos/);
  });

  it("rejects a bad value with a reason, and saves nothing", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const r = await saveVendorField(deps, id, "home_zip", "9453");
    expect(r).toMatchObject({ ok: false, reason: "Please share a 5-digit ZIP." });
    const p = await savePackage(deps, id, { category: "decor", name: "x", priceRule: "tiered", baseCents: 50000 });
    expect(p.ok).toBe(false);
  });

  it("a vendor outside the launch area is saved and waitlisted", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["cakes"]);
    await workOnline(deps, id);
    await saveVendorField(deps, id, "contact_name", "Rita");
    await saveVendorField(deps, id, "city", "San Francisco");
    const s = await saveVendorField(deps, id, "home_zip", "95814");
    expect(s.step.id).toBe("waitlisted");
    expect(await db.select().from(opsFlags).where(and(eq(opsFlags.entityId, id), eq(opsFlags.kind, "vendor_outside_launch_area")))).toHaveLength(1);
  });

  it("@petalandpop is saved as an Instagram source, queued for reading", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    const s = await chooseSource(deps, id, { choice: "link", link: "@petalandpop" });
    expect(s.ok).toBe(true);
    expect(s.profile.hasLink).toBe(true);
    const [src] = await db.select().from(vendorSources).where(eq(vendorSources.vendorId, id));
    expect(src).toMatchObject({ kind: "instagram", urlOrFile: "https://www.instagram.com/petalandpop", status: "queued" });
  });
});

describe("photos", () => {
  it("3 photos of the same setup: Mia asks for more before Submit", async () => {
    const { deps } = setup(["balloon arch", "balloon arch", "balloon arch", "backdrop"]);
    const id = await throughPrices(deps);
    await setFlag(deps, id, "prices_done");
    let s = await getOnboarding(deps, id);
    expect(s.step).toMatchObject({ id: "5", variant: "more_photos" });
    expect(s.step.question).toMatch(/backdrop or an outdoor setup/);
    await addPhoto(deps, id, { bytes: jpeg(99), ownWork: true });
    s = await getOnboarding(deps, id);
    expect(s.step.id).toBe("6b");
  });

  it("refuses a photo without the own-work tick, a non-image, or a repeat", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    expect((await addPhoto(deps, id, { bytes: jpeg(1), ownWork: false })).ok).toBe(false);
    expect((await addPhoto(deps, id, { bytes: new TextEncoder().encode("hello"), ownWork: true })).ok).toBe(false);
    expect((await addPhoto(deps, id, { bytes: jpeg(1), ownWork: true })).ok).toBe(true);
    expect((await addPhoto(deps, id, { bytes: jpeg(1), ownWork: true })).ok).toBe(false);
  });
});

describe("category asks", () => {
  it("a baker with no permit can finish the profile; pre-vetting flags no cake jobs", async () => {
    const { deps } = setup(["cake", "cupcakes", "cake table"]);
    const id = await throughPrices(deps, { categories: ["cakes"] });
    await throughTicks(deps, id);
    expect((await getOnboarding(deps, id)).step.id).toBe("8a");
    await saveVendorField(deps, id, "baker_permit", "none");
    // Then delivery: MastiPop prefers it; both fees needed when they deliver; terms stay off until answered.
    expect((await getOnboarding(deps, id)).step).toMatchObject({ id: "8b", variant: "cake_delivery", suggestCents: { same_city: 1000, bay_area: 2000 } });
    expect((await agreeTerms(deps, id)).ok).toBe(false);
    expect((await saveVendorField(deps, id, "cake_delivery", { delivers_to_venue: true, same_city_fee_cents: 1000 })).ok).toBe(false);
    expect((await saveVendorField(deps, id, "cake_delivery", { delivers_to_venue: true, same_city_fee_cents: 1000, bay_area_fee_cents: 2500 })).ok).toBe(true);
    expect((await getOnboarding(deps, id)).step.id).toBe("9");
    await agreeTerms(deps, id);
    const sub = await submitForReview(deps, id);
    expect(sub.profile.state).toBe("IN_REVIEW");
    const docs = sub.report?.checks.find((c) => c.name === "documents")?.evidence;
    expect(docs).toMatch(/no cake jobs/i);
    expect(docs).toMatch(/Delivers cake to the venue: \$10 in .+, \$25 elsewhere in the Bay Area/);
  });

  it("a Class B baker adds a permit photo before terms", async () => {
    const { deps } = setup(["cake", "cupcakes", "cake table"]);
    const id = await throughPrices(deps, { categories: ["cakes"] });
    await throughTicks(deps, id);
    await saveVendorField(deps, id, "baker_permit", "cfo_class_b");
    expect((await getOnboarding(deps, id)).step).toMatchObject({ id: "8a", variant: "permit_photo" });
    await addDocument(deps, id, { kind: "cfo_class_b", bytes: pdf() });
    expect((await getOnboarding(deps, id)).step).toMatchObject({ id: "8b", variant: "cake_delivery" });
    await saveVendorField(deps, id, "cake_delivery", { delivers_to_venue: false });
    expect((await getOnboarding(deps, id)).step.id).toBe("9");
  });

  it("a return-gift maker gives minimum order, lead time and venue delivery before Submit", async () => {
    const { deps } = setup(["gift bags", "favour boxes", "name tags"]);
    const id = await throughPrices(deps, { categories: ["return_gifts"] });
    await throughTicks(deps, id);
    expect((await agreeTerms(deps, id)).ok).toBe(false);
    await saveVendorField(deps, id, "return_gift", { min_qty: 10, lead_days: 7, delivers_to_venue: false, made_to_theme: true, generic: true });
    expect((await agreeTerms(deps, id)).ok).toBe(true);
  });
});

describe("the one reminder (fake clock)", () => {
  it("is sent once after a quiet day, about the next missing item only", async () => {
    const { deps, clock } = setup();
    const id = await createVendor(deps);
    await opening(deps, id, ["decor"]);
    await workOnline(deps, id);
    await saveVendorField(deps, id, "contact_name", "Meena Rao");
    await saveVendorField(deps, id, "city", "Fremont");
    await saveVendorField(deps, id, "home_zip", "94538");
    const num = phone();
    await markVerified(deps, id, "sms", num);

    const outbox = new MemoryOutbox();
    const handler = reminderHandler({ db, clock, config, send: createSenders({ mode: "log", outbox }) });
    const run = () => processDueJobs(db, { clock, handlers: { [REMINDER_JOB]: handler }, kinds: [REMINDER_JOB] });

    clock.advanceMinutes(config.vendor_onboarding.reminder_after_hours * 60 + 1);
    await run();
    const mine = outbox.items.filter((m) => m.to === num);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ channel: "sms", template: "vendor_onboarding_reminder" });
    // Pilot order: the email code comes right after the number.
    expect(mine[0].body).toContain("the next bit is a code to confirm your email.");

    clock.advanceMinutes(config.vendor_onboarding.reminder_after_hours * 60 * 3);
    await db.insert(scheduledJobs).values({ kind: REMINDER_JOB, entity: "vendor", entityId: id, runAt: clock.now() });
    await run();
    expect(outbox.items.filter((m) => m.to === num)).toHaveLength(1);
    const drops = await db.select().from(funnelEvents).where(and(eq(funnelEvents.sessionId, id), eq(funnelEvents.event, "vonb_drop")));
    expect(drops).toHaveLength(1);
  });
});
