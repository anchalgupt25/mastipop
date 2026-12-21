// Vendor onboarding on the server (flow 05): every answer is checked and saved here, the next question
// is worked out by code, and state changes go through transition(). Mia and the screens both call in.
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { opsFlags, portfolioItems, prevettingReports, vendorDocuments, vendorPackages, vendorReviewNotes, vendorServices, vendorSources, vendors } from "@/db/schema";
import { logFunnel } from "@/intake/funnel";
import { scheduleJob } from "@/jobs";
import type { ModelLog, ModelProvider } from "@/mia";
import { normaliseDestination } from "@/auth/vendor";
import { transition } from "@/state/transition";
import type { Clock } from "@/time";
import { activitiesToAge, agesNudge, checkActivityAges, toStored, type ActivityAges } from "./activity-ages";
import { categoryLabel, categoryOf, SPECIALTIES } from "./categories";
import { checkSeatingExtra, SEATING_EXTRA_NEEDED, seatingNeedsExtra, toVenueNeeds, type KidsSeating } from "./kids-seating";
import { CATEGORY_ANSWER_FIELDS, checkVendorField, type VendorField } from "./fields";
import { inLaunchArea } from "./launch-area";
import { blankProfile, loadProfile } from "./load";
import { PHOTO_TYPES, sniffType, type MediaStore } from "./media";
import { canEditPhotos, isInReview, isLive, LIVE_ADD_NOTE, photoShortfallNote } from "./photo-rules";
import { missingBeforeSubmit, MISSING_LABELS, nextMissingLabel } from "./p0";
import { tagPhoto } from "./photo-tag";
import { runPrevetting, type PrevettingReport } from "./prevetting";
import { suggestDisplayName, type DocumentKind, type VendorProfile } from "./profile";
import { checkPackage, publicPriceCents } from "./rate-card";
import { maxPackages } from "./pricing";
import { readRateCard } from "./ratecard-read";
import { detectSource } from "./sources";
import { nextVendorStep, type VendorStep } from "./steps";

export interface OnboardingDeps {
  db: Database;
  clock: Clock;
  config: Config;
  media?: MediaStore;
  model?: { provider: ModelProvider; log: ModelLog };
  /**
   * Set only by profile-edits.ts: a change the profile rules already allow in this state (sent for
   * review, or approved by the founder) is written past the sign-up lock. Never set from a request.
   */
  override?: boolean;
}

export interface OnboardingState {
  profile: VendorProfile;
  step: VendorStep;
  /** The single next missing item before Submit, in words; null when Submit is on. */
  nextMissing: string | null;
}

export type SaveResult = ({ ok: true; notice?: string } | { ok: false; reason: string }) & OnboardingState;

const mb = (cfg: Config) => Math.floor(cfg.vendor_onboarding.photo_max_bytes / 1_000_000);
const EDITABLE = ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED", "NEEDS_INFO"];
const MAX_PHOTOS = 12;

export async function getOnboarding(deps: Pick<OnboardingDeps, "db" | "config">, vendorId: string): Promise<OnboardingState> {
  const profile = await loadProfile(deps.db, vendorId);
  return { profile, step: nextVendorStep(profile, deps.config), nextMissing: nextMissingLabel(profile, deps.config) };
}

/** The first screen of /pro before anything is saved: no record yet, so a visit alone (a new browser,
 *  a link preview, a crawler) leaves nothing behind. The record starts at the first answer. */
export function blankOnboarding(config: Config): OnboardingState {
  const profile = blankProfile();
  return { profile, step: nextVendorStep(profile, config), nextMissing: nextMissingLabel(profile, config) };
}

/** A new vendor draft (STARTED), with its one reminder timer. Made at the first answer or code. */
export async function createVendor(deps: OnboardingDeps, init: { phone?: string } = {}): Promise<string> {
  const now = deps.clock.now();
  const [v] = await deps.db
    .insert(vendors)
    .values({ createdAt: now, lastActiveAt: now, ...(init.phone ? { phone: init.phone, phoneVerifiedAt: now } : {}) })
    .returning({ id: vendors.id });
  await scheduleJob(deps.db, {
    kind: "vendor_onboarding_reminder",
    entity: "vendor",
    entityId: v.id,
    runAt: new Date(now.getTime() + deps.config.vendor_onboarding.reminder_after_hours * 3_600_000),
  });
  await logFunnel(deps.db, { sessionId: v.id, event: "vonb_start", step: "1", props: {}, source: "server", at: now });
  return v.id;
}

async function touch(deps: OnboardingDeps, vendorId: string) {
  await deps.db.update(vendors).set({ lastActiveAt: deps.clock.now() }).where(eq(vendors.id, vendorId));
}

/** STARTED → PROFILE_DRAFT on the first saved answer. */
async function ensureDraft(deps: OnboardingDeps, vendorId: string) {
  const [v] = await deps.db.select({ state: vendors.onboardingState, version: vendors.version }).from(vendors).where(eq(vendors.id, vendorId));
  if (v?.state === "STARTED") await transition(deps.db, { entity: "vendor", id: vendorId, to: "PROFILE_DRAFT", actor: "vendor", expectedVersion: v.version, reason: "first answer saved" });
}

async function editable(deps: OnboardingDeps, vendorId: string): Promise<boolean> {
  if (deps.override) return true;
  const [v] = await deps.db.select({ state: vendors.onboardingState }).from(vendors).where(eq(vendors.id, vendorId));
  return !!v && EDITABLE.includes(v.state);
}

/** After any change: log the step the vendor moved to (flow 05 § Events). */
async function after(deps: OnboardingDeps, vendorId: string, before: string | null, result?: { ok: false; reason: string } | { ok: true; notice?: string }): Promise<SaveResult> {
  await touch(deps, vendorId);
  const state = await getOnboarding(deps, vendorId);
  if (before !== null && state.step.id !== before) {
    await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_step", step: state.step.id, props: { n: state.step.id }, source: "server", at: deps.clock.now() });
  }
  return { ...(result ?? { ok: true }), ...state };
}

async function stepNow(deps: OnboardingDeps, vendorId: string) {
  return (await getOnboarding(deps, vendorId)).step.id;
}

const COLUMNS: Partial<Record<VendorField, keyof typeof vendors.$inferInsert>> = {
  contact_name: "contactName",
  contact_email: "contactEmail",
  business_name: "businessName",
  display_name: "displayName",
  legal_name: "legalName",
  studio_address: "studioAddress",
  city: "city",
  home_zip: "homeZip",
  bio: "bio",
  story: "story",
  experience: "experience",
  motivations: "motivations",
  events_done: "eventsDone",
  service_area: "serviceArea",
  travel_fee_rule: "travelFeeRule",
  weekends: "weekends",
  baker_permit: "bakerPermit",
  categories: "categories",
};

/** Saves one checked field. Rejected values come back with a reason Mia can say. */
export async function saveVendorField(deps: OnboardingDeps, vendorId: string, field: string, value: unknown): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  const check = checkVendorField(field, value);
  if (!check.ok) return after(deps, vendorId, before, check);
  const f = field as VendorField;
  const v = check.value;
  const now = deps.clock.now();

  if (f === "specialties") {
    const { category: chip, items } = v as { category: string; items: string[] };
    const p = await loadProfile(deps.db, vendorId);
    if (!p.categories.includes(chip)) return after(deps, vendorId, before, { ok: false, reason: "Let's add that kind of work first, then tell me more about it." });
    const { category, subtype } = categoryOf(chip);
    // Mia's additions add up; the pro's tap on Continue (confirmSpecialties) sets the list as they left it.
    const known = new Set([...(p.specialties[chip] ?? []), ...items]);
    await deps.db
      .update(vendorServices)
      .set({ specialties: [...known], updatedAt: now })
      .where(and(eq(vendorServices.vendorId, vendorId), eq(vendorServices.category, category), eq(vendorServices.subtype, subtype)));
  } else if (CATEGORY_ANSWER_FIELDS.has(f)) {
    await deps.db
      .update(vendors)
      .set({ categoryAnswers: sql`${vendors.categoryAnswers} || ${JSON.stringify({ [f]: v })}::jsonb` })
      .where(eq(vendors.id, vendorId));
  } else {
    const col = COLUMNS[f]!;
    const set: Record<string, unknown> = { [col]: v };
    if (f === "contact_name") {
      const [cur] = await deps.db.select({ displayName: vendors.displayName }).from(vendors).where(eq(vendors.id, vendorId));
      if (!cur?.displayName) set.displayName = suggestDisplayName(v as string);
    }
    // Their story starts their bio, in their own words; they can change it on the profile card.
    if (f === "story" && v) {
      const [cur] = await deps.db.select({ bio: vendors.bio }).from(vendors).where(eq(vendors.id, vendorId));
      if (!cur?.bio) set.bio = (v as string).slice(0, 400);
    }
    if (f === "home_zip") set.waitlistedAt = inLaunchArea(v as string, deps.config) ? null : now;
    await deps.db.update(vendors).set(set).where(eq(vendors.id, vendorId));
    if (f === "categories") await syncServices(deps, vendorId, v as string[]);
    if (f === "contact_email") await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_email", step: "0e", props: {}, source: "server", at: now });
    if (f === "home_zip" && !inLaunchArea(v as string, deps.config)) {
      await deps.db.insert(opsFlags).values({ kind: "vendor_outside_launch_area", entity: "vendor", entityId: vendorId, note: `Home ZIP ${v as string}` });
    }
  }
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

/** One draft service per chosen category; services with no packages are dropped when unpicked. */
async function syncServices(deps: OnboardingDeps, vendorId: string, chips: string[]) {
  const existing = await deps.db.select().from(vendorServices).where(eq(vendorServices.vendorId, vendorId));
  for (const chip of chips) {
    const { category, subtype } = categoryOf(chip);
    if (!existing.some((s) => s.category === category && s.subtype === subtype)) {
      await deps.db.insert(vendorServices).values({ vendorId, category, subtype });
    }
  }
  const wanted = new Set(chips.map((c) => `${categoryOf(c).category}/${categoryOf(c).subtype}`));
  const drop = existing.filter((s) => !wanted.has(`${s.category}/${s.subtype}`)).map((s) => s.id);
  if (drop.length) {
    const used = await deps.db.select({ id: vendorPackages.serviceId }).from(vendorPackages).where(inArray(vendorPackages.serviceId, drop));
    const unused = drop.filter((id) => !used.some((u) => u.id === id));
    if (unused.length) await deps.db.delete(vendorServices).where(inArray(vendorServices.id, unused));
  }
}

/** Step 1b: the pro taps Continue (or Not sure yet) on one kind of work. Their own typed words stay. */
export async function confirmSpecialties(deps: OnboardingDeps, vendorId: string, chip: string, picked: string[], wantToTry: string[] = []): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  const p = await loadProfile(deps.db, vendorId);
  const options = SPECIALTIES[chip];
  if (!options || !p.categories.includes(chip)) return after(deps, vendorId, before, { ok: false, reason: "Let's add that kind of work first, then tell me more about it." });
  const ids = new Set(options.map((o) => o.id));
  const theirWords = (p.specialties[chip] ?? []).filter((x) => !ids.has(x));
  const items = [...new Set([...picked.filter((x) => ids.has(x)), ...theirWords])];
  const { category, subtype } = categoryOf(chip);
  await deps.db
    .update(vendorServices)
    .set({ specialties: items, wantToTry: wantToTry.filter((x) => ids.has(x) && !items.includes(x)), updatedAt: deps.clock.now() })
    .where(and(eq(vendorServices.vendorId, vendorId), eq(vendorServices.category, category), eq(vendorServices.subtype, subtype)));
  await deps.db
    .update(vendors)
    .set({ onboardingFlags: sql`${vendors.onboardingFlags} || ${JSON.stringify({ [`specialties_ok:${chip}`]: true })}::jsonb` })
    .where(eq(vendors.id, vendorId));
  return after(deps, vendorId, before);
}

/**
 * Step 1d, and "Activity ages" later: the pro taps the youngest safe age and the best range for one
 * activity they run, or skips it (null). Code checks the range. Saved straight away before approval; once
 * approved, a change goes through My profile and waits for the founder (profile-edits.ts, 2026-12-14).
 */
export async function saveActivityAges(deps: OnboardingDeps, vendorId: string, activity: string, ages: ActivityAges | null): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const who = await photoState(deps, vendorId);
  // Once approved, a change waits for the founder (profile-edits.ts writes it with override on Approve).
  const live = isLive(who.state) && !deps.override;
  if (!who.canEdit || live) return after(deps, vendorId, before, { ok: false, reason: live ? "Change your ages from My profile, so the team can check them first." : "Your ages can't be changed right now. Write to the team if something needs fixing." });
  const p = await loadProfile(deps.db, vendorId);
  const all = activitiesToAge(p);
  if (!all.some((a) => a.key === activity)) return after(deps, vendorId, before, { ok: false, reason: "Let's add that activity first, then its ages." });
  let value: ActivityAges | null = null;
  if (ages !== null) {
    const check = checkActivityAges(ages);
    if (!check.ok) return after(deps, vendorId, before, check);
    value = check.value;
  }
  await deps.db
    .update(vendorServices)
    .set({ activityAges: sql`${vendorServices.activityAges} || ${JSON.stringify({ [activity]: toStored(value) })}::jsonb`, updatedAt: deps.clock.now() })
    .where(and(eq(vendorServices.vendorId, vendorId), eq(vendorServices.category, "activity")));
  const r = await after(deps, vendorId, before);
  const nudge = value === null ? agesNudge(all.length) : null;
  return nudge ? { ...r, ok: true, notice: `No problem, you can add it anytime from Activity ages. ${nudge}` } : r;
}

export type SourceChoice = "link" | "ratecard" | "photos" | "chat";

/** Step 2: any one source is enough. A link is recognised and saved; reading it is slice 3. */
export async function chooseSource(
  deps: OnboardingDeps,
  vendorId: string,
  input: { choice: SourceChoice; link?: string; file?: { bytes: Uint8Array; name: string } },
): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (input.choice === "link") {
    const found = detectSource(input.link ?? "");
    if (!found) return after(deps, vendorId, before, { ok: false, reason: "I couldn't read that as a link. Try your Instagram handle, like @yourname, or your website address." });
    await deps.db.insert(vendorSources).values({ vendorId, kind: found.kind, urlOrFile: found.url });
    await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_source", props: { kind: found.kind }, source: "server", at: deps.clock.now() });
  } else if (input.choice === "ratecard") {
    const stored = await storeRateCard(deps, vendorId, input.file);
    if (!stored.ok) return after(deps, vendorId, before, stored);
    await deps.db.update(vendors).set({ sourceChoice: input.choice }).where(eq(vendors.id, vendorId));
    await ensureDraft(deps, vendorId);
    const read = await readIntoDrafts(deps, vendorId, stored.file);
    return after(deps, vendorId, before, { ok: true, notice: rateCardNotice(read, "early") });
  } else {
    await deps.db.insert(vendorSources).values({ vendorId, kind: input.choice, status: "not_needed" });
    await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_source", props: { kind: input.choice }, source: "server", at: deps.clock.now() });
  }
  await deps.db.update(vendors).set({ sourceChoice: input.choice }).where(eq(vendors.id, vendorId));
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

/** Saves a rate card or flyer file (photo or PDF) to private storage and as a source for the team. */
async function storeRateCard(
  deps: OnboardingDeps,
  vendorId: string,
  file: { bytes: Uint8Array; name: string } | undefined,
): Promise<{ ok: true; file: { bytes: Uint8Array; type: string } } | { ok: false; reason: string }> {
  if (!file || !deps.media) return { ok: false, reason: "Please add a photo or PDF of your rate card." };
  const type = sniffType(file.bytes);
  if (!type) return { ok: false, reason: "That file type doesn't work. A photo or a PDF is best." };
  if (file.bytes.byteLength > deps.config.vendor_onboarding.photo_max_bytes) return { ok: false, reason: `That file is too big. Please try one under ${mb(deps.config)} MB.` };
  const path = `${vendorId}/ratecard/${randomUUID()}`;
  await deps.media.put(path, file.bytes, type);
  await deps.db.insert(vendorSources).values({ vendorId, kind: "ratecard", urlOrFile: path });
  await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_source", props: { kind: "ratecard" }, source: "server", at: deps.clock.now() });
  return { ok: true, file: { bytes: file.bytes, type } };
}

export interface RateCardOutcome {
  listed: number;
  skipped: number;
  unreadable: boolean;
}

/**
 * Mia reads the card into draft prices, for areas config names (founder 2026-12-20: rentals). Every line is
 * checked by code and saved unconfirmed: the pro taps Confirm on each (hard rules 2 and 3). Null when no
 * area is read this way, or no model is set up; the file then waits for the team, as before.
 */
async function readIntoDrafts(deps: OnboardingDeps, vendorId: string, file: { bytes: Uint8Array; type: string }): Promise<RateCardOutcome | null> {
  if (!deps.model) return null;
  const p = await loadProfile(deps.db, vendorId);
  const areas = p.categories.filter((c) => deps.config.vendor_onboarding.read_rate_card_areas.includes(c));
  if (areas.length === 0) return null;
  const room = maxPackages(p.categories, deps.config) - p.packages.length;
  const read = await readRateCard(deps.model, { bytes: file.bytes, contentType: file.type }, areas.map((id) => ({ id, label: categoryLabel(id) })), room);
  let listed = 0;
  for (const d of read.drafts) {
    const r = await savePackage(deps, vendorId, d, "ratecard");
    if (r.ok) listed++;
  }
  await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_ratecard_read", props: { count: listed, result: read.unreadable ? "unreadable" : listed > 0 ? "listed" : "none" }, source: "server", at: deps.clock.now() });
  return { listed, skipped: read.skipped + read.drafts.length - listed, unreadable: read.unreadable };
}

/** What the pro is told after an upload. "early" = step 2r, before prices; "prices" = step 6. */
export function rateCardNotice(r: RateCardOutcome | null, when: "early" | "prices"): string {
  if (!r) return "Saved. The MastiPop team will read it; meanwhile, let's keep going.";
  if (r.unreadable || r.listed === 0) {
    return when === "early"
      ? "Saved. I couldn't read prices from it, so the MastiPop team will look at it. We'll add your prices together in a few steps."
      : "I couldn't read prices from that file, so the MastiPop team will look at it. Meanwhile, add your items below.";
  }
  const items = `${r.listed} ${r.listed === 1 ? "item" : "items"}`;
  const skipped = r.skipped > 0 ? ` I left out ${r.skipped} I couldn't read clearly; add ${r.skipped === 1 ? "it" : "them"} yourself.` : "";
  return when === "early"
    ? `Saved. I listed ${items} from it. When we get to prices, check each one and tap Confirm.${skipped}`
    : `I listed ${items} from it. Check each price and tap Confirm.${skipped}`;
}

/** Step 6: a rate card or flyer added while pricing; read into drafts where config says so. */
export async function addPriceList(deps: OnboardingDeps, vendorId: string, file: { bytes: Uint8Array; name: string }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  const stored = await storeRateCard(deps, vendorId, file);
  if (!stored.ok) return after(deps, vendorId, before, stored);
  const read = await readIntoDrafts(deps, vendorId, stored.file);
  return after(deps, vendorId, before, { ok: true, notice: rateCardNotice(read, "prices") });
}

const WORK_ERRORS = {
  instagram: "That doesn't look like an Instagram handle. Try @yourbusiness or instagram.com/yourbusiness.",
  facebook: "That doesn't look like a Facebook page. Try facebook.com/yourpage.",
  website: "That doesn't look like a website address. Try yourbusiness.com.",
} as const;

/**
 * Step 2 and 2w: their Instagram and/or Facebook page, and their website. Each is checked to be what
 * its box says; nothing is saved if one is wrong. Saving a page clears an earlier "I don't have one".
 */
export type WorkLink = { kind: "instagram" | "facebook" | "website"; url: string };

/** Each link must be what its box says. Pure, so a change waiting for review is checked the same way. */
export function checkWorkLinks(input: { instagram?: string; facebook?: string; website?: string }): { ok: true; value: WorkLink[] } | { ok: false; reason: string } {
  const found: WorkLink[] = [];
  for (const kind of ["instagram", "facebook", "website"] as const) {
    let raw = String(input[kind] ?? "").trim().slice(0, 300);
    if (!raw) continue;
    if (kind === "instagram" && /^[A-Za-z0-9._]{2,30}$/.test(raw)) raw = `@${raw}`;
    const d = detectSource(raw);
    if (!d || d.kind !== kind) return { ok: false, reason: WORK_ERRORS[kind] };
    found.push({ kind, url: d.url });
  }
  if (!found.length) return { ok: false, reason: "Please share at least one link." };
  return { ok: true, value: found };
}

export async function saveWorkLinks(deps: OnboardingDeps, vendorId: string, input: { instagram?: string; facebook?: string; website?: string }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const checked = checkWorkLinks(input);
  if (!checked.ok) return after(deps, vendorId, before, checked);
  const found = checked.value;
  const have = await deps.db.select({ url: vendorSources.urlOrFile }).from(vendorSources).where(eq(vendorSources.vendorId, vendorId));
  for (const f of found) {
    if (have.some((h) => h.url === f.url)) continue;
    await deps.db.insert(vendorSources).values({ vendorId, kind: f.kind, urlOrFile: f.url });
    await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_source", props: { kind: f.kind }, source: "server", at: deps.clock.now() });
  }
  const clear: Record<string, boolean> = {};
  if (found.some((f) => f.kind !== "website")) clear.no_social = false;
  if (found.some((f) => f.kind === "website")) clear.no_website = false;
  await deps.db
    .update(vendors)
    .set({ sourceChoice: "link", onboardingFlags: sql`${vendors.onboardingFlags} || ${JSON.stringify(clear)}::jsonb` })
    .where(eq(vendors.id, vendorId));
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

/** Step 2, 2w and 2r answers that aren't a link or a file. */
export async function answerWorkStep(
  deps: OnboardingDeps,
  vendorId: string,
  answer: "no_social" | "no_website" | "prices_on_website" | "ratecard_together",
): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (answer === "prices_on_website") {
    const p = await loadProfile(deps.db, vendorId);
    if (!p.links.some((l) => l.kind === "website")) return after(deps, vendorId, before, { ok: false, reason: "Please share your website first." });
  }
  const set: Record<string, boolean> = { [answer]: true };
  await deps.db
    .update(vendors)
    .set({ onboardingFlags: sql`${vendors.onboardingFlags} || ${JSON.stringify(set)}::jsonb` })
    .where(eq(vendors.id, vendorId));
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

/** A step with no field of its own is done (profile_ok, prices_done, photos_skipped). */
export async function setFlag(deps: OnboardingDeps, vendorId: string, flag: "profile_ok" | "prices_done" | "photos_skipped" | "categories_ok", on = true): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (flag === "photos_skipped") {
    const p = await loadProfile(deps.db, vendorId);
    if (!p.hasLink) return after(deps, vendorId, before, { ok: false, reason: `I need at least ${deps.config.vendor_p0.min_work_photos_alpha} photos, or a link to your work.` });
  }
  if (flag === "prices_done") {
    const p = await loadProfile(deps.db, vendorId);
    if (!p.packages.some((k) => k.confirmed)) return after(deps, vendorId, before, { ok: false, reason: "Please confirm at least one package with a price." });
  }
  await deps.db
    .update(vendors)
    .set({ onboardingFlags: sql`${vendors.onboardingFlags} || ${JSON.stringify({ [flag]: on })}::jsonb` })
    .where(eq(vendors.id, vendorId));
  return after(deps, vendorId, before);
}

/**
 * Pilot, with sign-up texts off: the mobile as typed, saved unconfirmed. The founder confirms it with a
 * call. A number already on another profile is refused (it stays unique); a confirmed one isn't changed here.
 */
export async function savePhone(deps: OnboardingDeps, vendorId: string, raw: string): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const number = normaliseDestination("sms", raw);
  if (!number) return after(deps, vendorId, before, { ok: false, reason: "That doesn't look like a mobile number. Please type the 10-digit number, like (408) 555-0142." });
  const [me] = await deps.db.select({ phone: vendors.phone, ok: vendors.phoneVerifiedAt }).from(vendors).where(eq(vendors.id, vendorId));
  if (!me || me.ok) return after(deps, vendorId, before, { ok: false, reason: "Your mobile number is already confirmed. To change it, please ask the MastiPop team." });
  const [taken] = await deps.db.select({ id: vendors.id }).from(vendors).where(eq(vendors.phone, number));
  if (taken && taken.id !== vendorId) {
    return after(deps, vendorId, before, { ok: false, reason: "That number is already on a MastiPop profile. If it's yours, please sign in instead, or use a different number." });
  }
  await deps.db.update(vendors).set({ phone: number }).where(eq(vendors.id, vendorId));
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

/** Step 8z: where MastiPop pays them. Same as their mobile, or another Zelle phone or email. */
export async function saveZelle(deps: OnboardingDeps, vendorId: string, input: { same: boolean; other?: string }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now. To change your Zelle, please ask them." });
  let zelle: string | null;
  if (input.same) {
    const [v] = await deps.db.select({ phone: vendors.phone }).from(vendors).where(eq(vendors.id, vendorId));
    zelle = v?.phone ?? null;
    if (!zelle) return after(deps, vendorId, before, { ok: false, reason: "I don't have your mobile yet. Please type the phone number or email on your Zelle." });
  } else {
    const raw = String(input.other ?? "").trim().slice(0, 120);
    zelle = raw.includes("@") ? normaliseDestination("email", raw) : normaliseDestination("sms", raw);
    if (!zelle) return after(deps, vendorId, before, { ok: false, reason: "Please type the phone number or email on your Zelle, like (408) 555-0142 or you@example.com." });
  }
  await deps.db.update(vendors).set({ zelle }).where(eq(vendors.id, vendorId));
  return after(deps, vendorId, before);
}

/** Records a phone or email the vendor just proved with a code. */
export async function markVerified(deps: OnboardingDeps, vendorId: string, channel: "sms" | "email", destination: string): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const now = deps.clock.now();
  await deps.db
    .update(vendors)
    .set(channel === "sms" ? { phone: destination, phoneVerifiedAt: now } : { email: destination, emailVerifiedAt: now })
    .where(eq(vendors.id, vendorId));
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

// ---------- the rate card ----------

export interface PackageSave {
  packageId?: string;
  seatingExtraCents?: number | null;
  category: string;
  name: string;
  tier?: string | null;
  includes?: string | null;
  priceRule: string;
  baseCents?: number | null;
  capKids?: number | null;
  extraPerKidCents?: number | null;
  rateCents?: number | null;
  minHours?: number | null;
  extras?: string | null;
  themeable?: boolean | null;
  leadTimeDays?: number | null;
}

async function serviceFor(deps: OnboardingDeps, vendorId: string, chip: string): Promise<string> {
  const { category, subtype } = categoryOf(chip);
  const [s] = await deps.db
    .select({ id: vendorServices.id })
    .from(vendorServices)
    .where(and(eq(vendorServices.vendorId, vendorId), eq(vendorServices.category, category), eq(vendorServices.subtype, subtype)));
  if (s) return s.id;
  const [created] = await deps.db.insert(vendorServices).values({ vendorId, category, subtype }).returning({ id: vendorServices.id });
  return created.id;
}

async function ownPackage(deps: OnboardingDeps, vendorId: string, packageId: string): Promise<boolean> {
  const [row] = await deps.db
    .select({ id: vendorPackages.id })
    .from(vendorPackages)
    .innerJoin(vendorServices, eq(vendorPackages.serviceId, vendorServices.id))
    .where(and(eq(vendorPackages.id, packageId), eq(vendorServices.vendorId, vendorId)));
  return !!row;
}

/** Adds or edits a draft package. A changed price needs the vendor's Confirm tap again. */
export async function savePackage(deps: OnboardingDeps, vendorId: string, input: PackageSave, source: "chat" | "ratecard" = "chat"): Promise<SaveResult & { packageId?: string }> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  const p = await loadProfile(deps.db, vendorId);
  const chip = input.category || p.categories[0];
  if (!chip || !p.categories.includes(chip)) return after(deps, vendorId, before, { ok: false, reason: "Which of your services is this package for?" });
  const { packageId, category: _c, ...rest } = input;
  void _c;
  const check = checkPackage(rest);
  if (!check.ok) return after(deps, vendorId, before, check);
  const pkg = check.value;
  if (!packageId && p.packages.length >= maxPackages(p.categories, deps.config)) return after(deps, vendorId, before, { ok: false, reason: "That's plenty of packages for now. Edit one of them instead." });
  const values = {
    serviceId: await serviceFor(deps, vendorId, chip),
    name: pkg.name,
    tier: pkg.tier ?? null,
    includes: pkg.includes ?? null,
    priceRule: pkg.priceRule,
    baseCents: pkg.baseCents ?? null,
    capKids: pkg.capKids ?? null,
    extraPerKidCents: pkg.extraPerKidCents ?? null,
    rateCents: pkg.rateCents ?? null,
    minHours: pkg.minHours ?? null,
    extras: pkg.extras ?? null,
    themeable: pkg.themeable ?? null,
    leadTimeDays: pkg.leadTimeDays ?? null,
    publicPriceCents: publicPriceCents(pkg),
    // Kept only where it applies (activities, bringing seating costs more); the form asks for it there.
    seatingExtraCents: seatingNeedsExtra(p, chip) ? (pkg.seatingExtraCents ?? null) : null,
    source,
    confirmedAt: null,
  };
  let id = packageId;
  if (packageId) {
    if (!(await ownPackage(deps, vendorId, packageId))) return after(deps, vendorId, before, { ok: false, reason: "I couldn't find that package." });
    await deps.db.update(vendorPackages).set(values).where(eq(vendorPackages.id, packageId));
  } else {
    const [row] = await deps.db.insert(vendorPackages).values(values).returning({ id: vendorPackages.id });
    id = row.id;
  }
  await deps.db.update(vendors).set({ onboardingFlags: sql`${vendors.onboardingFlags} - 'prices_done'` }).where(eq(vendors.id, vendorId));
  await ensureDraft(deps, vendorId);
  return { ...(await after(deps, vendorId, before)), packageId: id };
}

/** The vendor's Confirm tap on a price: nothing is used until they say so. */
export async function confirmPackage(deps: OnboardingDeps, vendorId: string, packageId: string): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await ownPackage(deps, vendorId, packageId))) return after(deps, vendorId, before, { ok: false, reason: "I couldn't find that package." });
  const p = await loadProfile(deps.db, vendorId);
  const k = p.packages.find((x) => x.id === packageId);
  if (k && seatingNeedsExtra(p, k.category) && !k.seatingExtraCents) return after(deps, vendorId, before, { ok: false, reason: SEATING_EXTRA_NEEDED });
  await deps.db.update(vendorPackages).set({ confirmedAt: deps.clock.now() }).where(eq(vendorPackages.id, packageId));
  return after(deps, vendorId, before);
}

/**
 * Step 1t, and "Kids' tables and chairs" later (while prices can still change): can they bring seating
 * when the venue has none, and does it cost more. Turning on "costs more" sends confirmed activity prices
 * without the extra back to drafts; turning it off clears the extras, so a price never carries a stale one.
 */
export async function setKidsSeating(deps: OnboardingDeps, vendorId: string, input: { brings: boolean; costsMore?: boolean | null }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  const p = await loadProfile(deps.db, vendorId);
  if (!p.categories.includes("activities")) return after(deps, vendorId, before, { ok: false, reason: "This one is only for activities and games." });
  const seating: KidsSeating = { brings: input.brings === true, costsMore: input.brings === true && typeof input.costsMore === "boolean" ? input.costsMore : null };
  const [svc] = await deps.db.select({ id: vendorServices.id }).from(vendorServices).where(and(eq(vendorServices.vendorId, vendorId), eq(vendorServices.category, "activity")));
  if (!svc) return after(deps, vendorId, before, { ok: false, reason: "This one is only for activities and games." });
  await deps.db.update(vendorServices).set({ venueNeeds: toVenueNeeds(seating), updatedAt: deps.clock.now() }).where(eq(vendorServices.id, svc.id));
  if (seating.costsMore === true) {
    const stale = await deps.db
      .update(vendorPackages)
      .set({ confirmedAt: null })
      .where(and(eq(vendorPackages.serviceId, svc.id), sql`${vendorPackages.seatingExtraCents} is null`, sql`${vendorPackages.confirmedAt} is not null`))
      .returning({ id: vendorPackages.id });
    if (stale.length) await deps.db.update(vendors).set({ onboardingFlags: sql`${vendors.onboardingFlags} - 'prices_done'` }).where(eq(vendors.id, vendorId));
  } else {
    await deps.db.update(vendorPackages).set({ seatingExtraCents: null }).where(eq(vendorPackages.serviceId, svc.id));
  }
  await ensureDraft(deps, vendorId);
  return after(deps, vendorId, before);
}

/** The extra for kids' tables and chairs on one activity price (integer cents above zero). */
export async function setSeatingExtra(deps: OnboardingDeps, vendorId: string, packageId: string, cents: unknown): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  if (!(await ownPackage(deps, vendorId, packageId))) return after(deps, vendorId, before, { ok: false, reason: "I couldn't find that package." });
  const p = await loadProfile(deps.db, vendorId);
  const k = p.packages.find((x) => x.id === packageId);
  if (!k || !seatingNeedsExtra(p, k.category)) return after(deps, vendorId, before, { ok: false, reason: "That price doesn't need an extra for tables and chairs." });
  const check = checkSeatingExtra(cents);
  if (!check.ok) return after(deps, vendorId, before, check);
  await deps.db.update(vendorPackages).set({ seatingExtraCents: check.value }).where(eq(vendorPackages.id, packageId));
  return after(deps, vendorId, before);
}

export async function removePackage(deps: OnboardingDeps, vendorId: string, packageId: string): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!(await editable(deps, vendorId))) return after(deps, vendorId, before, { ok: false, reason: "Your profile is with the MastiPop team now, so it can't be changed here." });
  if (await ownPackage(deps, vendorId, packageId)) await deps.db.delete(vendorPackages).where(eq(vendorPackages.id, packageId));
  return after(deps, vendorId, before);
}

// ---------- photos and documents ----------

/** A work photo. The vendor ticks "my own work, OK to show clients" for every upload (hard rule 10). */
export async function addPhoto(deps: OnboardingDeps, vendorId: string, input: { bytes: Uint8Array; ownWork: boolean }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!deps.media) throw new Error("no media store");
  const who = await photoState(deps, vendorId);
  if (!who.canEdit) return after(deps, vendorId, before, { ok: false, reason: PHOTOS_LOCKED });
  if (!input.ownWork) return after(deps, vendorId, before, { ok: false, reason: "Please tick that these are your own work and OK to show clients." });
  if (input.bytes.byteLength > deps.config.vendor_onboarding.photo_max_bytes) return after(deps, vendorId, before, { ok: false, reason: `That photo is too big. Please try one under ${mb(deps.config)} MB.` });
  const type = sniffType(input.bytes);
  if (!type || !(PHOTO_TYPES as readonly string[]).includes(type)) return after(deps, vendorId, before, { ok: false, reason: "That file isn't a photo I can use. JPEG, PNG or HEIC work best." });
  const p = await loadProfile(deps.db, vendorId);
  if (p.photos.length >= MAX_PHOTOS) return after(deps, vendorId, before, { ok: false, reason: `That's ${MAX_PHOTOS} photos, plenty for now. Remove one to add another.` });
  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  if (p.photos.some((ph) => ph.sha256 === sha256)) return after(deps, vendorId, before, { ok: false, reason: "You've already added that photo." });
  const path = `${vendorId}/photos/${randomUUID()}`;
  await deps.media.put(path, input.bytes, type);
  const tag = deps.model ? await tagPhoto(deps.model, { bytes: input.bytes, contentType: type, sha256, category: p.categories[0] ?? "" }) : null;
  const now = deps.clock.now();
  await deps.db.insert(portfolioItems).values({
    vendorId,
    storagePath: path,
    contentType: type,
    sha256,
    source: "upload",
    tags: tag ? { setup: tag.setup, kind: tag.place } : null,
    confirmedOwnWorkAt: now,
    // Live pros: a new photo waits for the founder's check before clients see it.
    needsCheckAt: isLive(who.state) ? now : null,
  });
  await ensureDraft(deps, vendorId);
  await notePhotoChange(deps, vendorId, who.state);
  const r = await after(deps, vendorId, before);
  return isLive(who.state) ? { ...r, ok: true, notice: LIVE_ADD_NOTE } : r;
}

const PHOTOS_LOCKED = "Your photos can't be changed right now. Write to the team if something needs fixing.";

async function photoState(deps: OnboardingDeps, vendorId: string) {
  const [v] = await deps.db.select({ state: vendors.onboardingState, removedAt: vendors.removedAt }).from(vendors).where(eq(vendors.id, vendorId));
  return { state: v?.state ?? "", canEdit: !!v && (canEditPhotos(v.state, !!v.removedAt) || (!!deps.override && !v.removedAt)) };
}

/** Sent for review or live: one "I updated my photos" line in the founder's thread per hour of changes. */
async function notePhotoChange(deps: OnboardingDeps, vendorId: string, state: string) {
  if (!isInReview(state) && !isLive(state)) return;
  const now = deps.clock.now();
  const body = isLive(state) ? "I updated my photos. Any new ones are waiting for your check." : "I updated my photos.";
  const [last] = await deps.db
    .select({ id: vendorReviewNotes.id, kind: vendorReviewNotes.kind, author: vendorReviewNotes.author, at: vendorReviewNotes.createdAt })
    .from(vendorReviewNotes)
    .where(eq(vendorReviewNotes.vendorId, vendorId))
    .orderBy(desc(vendorReviewNotes.createdAt))
    .limit(1);
  if (last && last.kind === "photos" && last.author === "pro" && now.getTime() - last.at.getTime() < 3_600_000) {
    await deps.db.update(vendorReviewNotes).set({ createdAt: now, body }).where(eq(vendorReviewNotes.id, last.id));
    return;
  }
  await deps.db.insert(vendorReviewNotes).values({ vendorId, author: "pro", kind: "photos", body, createdAt: now });
}

/** Removing deletes the row and the file. Allowed under the minimum, with a plain note; submitting waits (P0). */
export async function removePhoto(deps: OnboardingDeps, vendorId: string, photoId: string): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const who = await photoState(deps, vendorId);
  if (!who.canEdit) return after(deps, vendorId, before, { ok: false, reason: PHOTOS_LOCKED });
  const [gone] = await deps.db
    .delete(portfolioItems)
    .where(and(eq(portfolioItems.id, photoId), eq(portfolioItems.vendorId, vendorId)))
    .returning({ path: portfolioItems.storagePath });
  if (!gone) return after(deps, vendorId, before, { ok: false, reason: "I couldn't find that photo. It may already be removed." });
  if (deps.media) await deps.media.remove([gone.path]);
  await notePhotoChange(deps, vendorId, who.state);
  const r = await after(deps, vendorId, before);
  const notice = photoShortfallNote({ state: who.state, count: r.profile.photos.length, hasLink: r.profile.hasLink }, deps.config);
  return notice ? { ...r, ok: true, notice } : r;
}

export async function addDocument(deps: OnboardingDeps, vendorId: string, input: { kind: DocumentKind; bytes: Uint8Array }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  if (!deps.media) throw new Error("no media store");
  if (input.bytes.byteLength > deps.config.vendor_onboarding.photo_max_bytes) return after(deps, vendorId, before, { ok: false, reason: `That file is too big. Please try one under ${mb(deps.config)} MB.` });
  const type = sniffType(input.bytes);
  if (!type) return after(deps, vendorId, before, { ok: false, reason: "That file type doesn't work. A photo or a PDF is best." });
  const path = `${vendorId}/documents/${randomUUID()}`;
  await deps.media.put(path, input.bytes, type);
  await deps.db.insert(vendorDocuments).values({ vendorId, kind: input.kind, storagePath: path, contentType: type });
  return after(deps, vendorId, before);
}

// ---------- taps ----------

/** The 18+ tick and how they want job alerts, text or WhatsApp (taps, never typed). Choosing one is the OK. */
export async function confirmTicks(deps: OnboardingDeps, vendorId: string, input: { age: boolean; channel: "sms" | "whatsapp" | null }): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const now = deps.clock.now();
  const channel = input.channel === "sms" || input.channel === "whatsapp" ? input.channel : null;
  await deps.db
    .update(vendors)
    .set({
      ageConfirmedAt: input.age ? now : null,
      contactChannel: channel,
      jobAlertsOkAt: channel ? now : null,
      whatsappOptIn: channel === "whatsapp",
      whatsappOptInAt: channel === "whatsapp" ? now : null,
    })
    .where(eq(vendors.id, vendorId));
  if (!input.age) return after(deps, vendorId, before, { ok: false, reason: `MastiPop partners need to be ${deps.config.vendor_p0.min_age} or older.` });
  if (!channel) return after(deps, vendorId, before, { ok: false, reason: "Please pick text or WhatsApp, so I can tell you when a party fits." });
  return after(deps, vendorId, before);
}

/** "I agree": PROFILE_DRAFT → TERMS_ACCEPTED, which transition() allows only when P0 is complete. */
export async function agreeTerms(deps: OnboardingDeps, vendorId: string): Promise<SaveResult> {
  const before = await stepNow(deps, vendorId);
  const p = await loadProfile(deps.db, vendorId);
  const missing = missingBeforeSubmit(p, deps.config).filter((i) => i !== "terms_accepted");
  if (missing.length) return after(deps, vendorId, before, { ok: false, reason: `Before you agree, I still need ${MISSING_LABELS[missing[0]]}.` });
  if (p.state === "PROFILE_DRAFT") {
    const now = deps.clock.now();
    await transition(deps.db, {
      entity: "vendor",
      id: vendorId,
      to: "TERMS_ACCEPTED",
      actor: "vendor",
      expectedVersion: p.version,
      reason: "tapped I agree",
      payload: { terms_version: deps.config.vendor_onboarding.terms_version },
      set: { termsAcceptedAt: now, termsVersion: deps.config.vendor_onboarding.terms_version },
    });
  }
  return after(deps, vendorId, before);
}

export type SubmitResult = SaveResult & { report?: PrevettingReport };

/** "Submit for review": Mia's pre-vetting report, then IN_REVIEW (or back to the draft with what's missing). */
export async function submitForReview(deps: OnboardingDeps, vendorId: string): Promise<SubmitResult> {
  const before = await stepNow(deps, vendorId);
  let p = await loadProfile(deps.db, vendorId);
  const missing = missingBeforeSubmit(p, deps.config);
  if (missing.length) return after(deps, vendorId, before, { ok: false, reason: `I still need ${MISSING_LABELS[missing[0]]}.` });
  if (p.state === "PROFILE_DRAFT" && p.termsAccepted) {
    await transition(deps.db, { entity: "vendor", id: vendorId, to: "TERMS_ACCEPTED", actor: "vendor", expectedVersion: p.version, reason: "submitted again after edits" });
    p = await loadProfile(deps.db, vendorId);
  }
  if (p.state !== "TERMS_ACCEPTED") return after(deps, vendorId, before, { ok: false, reason: "This profile has already been sent for review." });

  const report = runPrevetting(p, deps.config);
  await deps.db.insert(prevettingReports).values({ vendorId, checks: report.checks, overall: report.overall });
  const pre = await transition(deps.db, { entity: "vendor", id: vendorId, to: "PRE_VETTED", actor: "mia", expectedVersion: p.version, reason: "pre-vetting report", payload: { overall: report.overall } });
  const now = deps.clock.now();
  if (report.overall === "not_yet") {
    await transition(deps.db, { entity: "vendor", id: vendorId, to: "PROFILE_DRAFT", actor: "system", expectedVersion: pre.version, reason: "pre-vetting: not yet" });
    const failed = report.checks.find((c) => c.result === "fail");
    return { ...(await after(deps, vendorId, before, { ok: false, reason: `Not quite ready yet: ${failed?.evidence ?? "something is missing"}.` })), report };
  }
  await transition(deps.db, { entity: "vendor", id: vendorId, to: "IN_REVIEW", actor: "system", expectedVersion: pre.version, reason: `pre-vetting: ${report.overall}`, set: { submittedAt: now } });
  await deps.db.insert(opsFlags).values({ kind: "vendor_review", entity: "vendor", entityId: vendorId, note: `New vendor to review (pre-vetting: ${report.overall})` });
  await logFunnel(deps.db, { sessionId: vendorId, event: "vonb_submit", props: { result: report.overall }, source: "server", at: now });
  return { ...(await after(deps, vendorId, before)), report };
}
