"use server";
// Server actions for the vendor app (/vendor): onboarding with Mia (flow 05) and sign-in (flow 06).
// Anyone can call a Server Action directly, so every input is checked here, and the vendor is always
// the one in the session cookie, never an id from the browser.
import { canEditPhotos } from "@/vendor/photo-rules";
import { stageFor, type Stage } from "@/vendor/stages";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { config } from "@/config";
import { vendors } from "@/db/schema";
import { createVendorSession, draftForEmail, endVendorSession, maskPhone, normaliseDestination, sendVendorCode, vendorFromSession, verifyVendorCode, type CodeChannel } from "@/auth/vendor";
import { resolveSendMode } from "@/adapters";
import { twilioVerifier, type SmsVerifier } from "@/auth/verify";
import { logFunnel } from "@/intake/funnel";
import { serverDb } from "@/server/db";
import { serverSenders } from "@/server/senders";
import { dropRepeats, returningLine } from "@/vendor/opening";
import { recordVendorMessage, vendorChatHistory, vendorChatTurn, vendorOpeningLine, onboardingDeps, vendorMedia, type ChatMessage } from "@/server/vendor-onboarding";
import { attachReplyFile, proInbox, proReply } from "@/ops/pro-review";
import { friendlyLocal, systemClock } from "@/time";
import { categoryLabel } from "@/vendor/categories";
import {
  addDocument,
  addPhoto,
  agreeTerms,
  blankOnboarding,
  addPriceList,
  chooseSource,
  confirmPackage,
  confirmSpecialties,
  confirmTicks,
  createVendor,
  getOnboarding,
  markVerified,
  saveWorkLinks,
  answerWorkStep,
  savePhone,
  saveZelle,
  removePackage,
  removePhoto,
  saveActivityAges,
  setKidsSeating,
  setSeatingExtra,
  saveVendorField,
  savePackage,
  setFlag,
  submitForReview,
  type OnboardingState,
  type PackageSave,
  type SaveResult,
} from "@/vendor/onboarding";
import { activitiesToAge, type ActivityAges } from "@/vendor/activity-ages";
import { describeSeating, seatingNeedsExtra } from "@/vendor/kids-seating";
import { missingBeforeSubmit } from "@/vendor/p0";
import type { DocumentKind } from "@/vendor/profile";
import { describePrice } from "@/vendor/rate-card";
import type { VendorStep } from "@/vendor/steps";
import { termsSummary } from "@/vendor/terms";
import { releaseTestVendor, testToolsOn } from "@/vendor/test-reset";
import { changeProfile, editMode, parseChange, pendingChanges, recentDecisions, withdrawChange, type EditMode } from "@/vendor/profile-edits";
import { loadProfile } from "@/vendor/load";

const SESSION_COOKIE = "mp_vendor";
const RETURNING_AFTER_MS = 30 * 60_000;

export interface VendorView {
  messages: ChatMessage[];
  step: VendorStep;
  nextMissing: string | null;
  /** "Almost ready for jobs": share of the P0 items in place, 0 to 1. */
  progress: number;
  stage: Stage | null;
  profile: {
    state: string;
    categories: { id: string; label: string }[];
    specialties: Record<string, string[]>;
    contactName: string | null;
    businessName: string | null;
    displayName: string | null;
    bio: string | null;
    city: string | null;
    phoneMasked: string | null;
    email: string | null;
    /** Step 0e: the email they gave early, unconfirmed (prefills the code step). */
    contactEmail: string | null;
    serviceArea: { cities?: string[]; miles?: number } | null;
    travelFeeRule: { free_cities?: string[]; free_miles?: number; fee_outside_cents?: number } | null;
    weekends: { sat: boolean; sun: boolean } | null;
    bakerPermit: string | null;
    hasLink: boolean;
    sourceChoice: string | null;
    emailVerified: boolean;
  };
  packages: { seatingExtraCents: number | null; needsSeatingExtra: boolean; id: string; category: string; categoryLabel: string; name: string; includes: string | null; price: string; confirmed: boolean; priceRule: string; baseCents: number | null; capKids: number | null; extraPerKidCents: number | null; rateCents: number | null; minHours: number | null }[];
  photos: { id: string; url: string; needsCheck: boolean }[];
  /** They may add or remove photos now (any time before approval, and after it). */
  photosEditable: boolean;
  /** Step 1d: each activity they run, with its ages (null = skipped, undefined = not asked yet). */
  activityAges: { key: string; label: string; ages: ActivityAges | null | undefined }[];
  /** They may change activity ages now (the same states as photos). */
  agesEditable: boolean;
  /** Step 1t: kids' tables and chairs (activities only); null = not asked or no activities. */
  kidsSeating: { brings: boolean; costsMore: boolean | null; words: string } | null;
  /** They may change the seating answer and its extras (while prices can change: before sending). */
  seatingEditable: boolean;
  terms: string[];
  cities: string[];
  code?: { channel: CodeChannel; to: string; shownAs: string };
  /** Messages with the MastiPop team once they've sent their profile (the review thread). */
  inbox?: { thread: { id: string; fromTeam: boolean; body: string; atText: string }[]; lastQuestion: string | null };
  /** Local dev builds only (never live): the code, shown on the page so testing doesn't need a phone. */
  devCode?: string;
  /** Local dev builds only: show the "Start over" button for repeat test runs. */
  testTools?: boolean;
  error?: string;
  notice?: string;
}

const db = () => serverDb();
const deps = () => onboardingDeps(db());
const cookieOpts = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: config.auth.vendor_session_days * 86_400 });
const showCodes = () => process.env.NODE_ENV === "development" && process.env.SEND_MODE !== "live";

async function ip(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
}

function smsVerifier(): SmsVerifier | undefined {
  if (resolveSendMode() !== "live") return undefined; // live only in a production build, like email
  const e = process.env;
  if (!e.TWILIO_ACCOUNT_SID || !e.TWILIO_API_KEY_SID || !e.TWILIO_API_KEY_SECRET || !e.TWILIO_VERIFY_SERVICE_SID) throw new Error("SEND_MODE=live needs the Twilio Verify keys (see .env.example)");
  return twilioVerifier({ accountSid: e.TWILIO_ACCOUNT_SID, keySid: e.TWILIO_API_KEY_SID, keySecret: e.TWILIO_API_KEY_SECRET, serviceSid: e.TWILIO_VERIFY_SERVICE_SID });
}

const authDeps = () => ({ db: db(), clock: deps().clock, config, send: serverSenders(db()), sms: smsVerifier() });

async function currentVendor(): Promise<string | null> {
  // Read the cookie first: it marks the page as per-request before anything reads the clock.
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return vendorFromSession({ db: db(), clock: deps().clock, config }, token);
}

/** Signed in on this device as a pro with a confirmed phone or email (not just a blank draft). */
export async function signedInPro(): Promise<boolean> {
  const id = await currentVendor();
  if (!id) return false;
  const [v] = await db().select({ phone: vendors.phoneVerifiedAt, email: vendors.emailVerifiedAt }).from(vendors).where(eq(vendors.id, id));
  return !!(v?.phone || v?.email);
}

/** The pro on this device. A first-time visitor has no record yet (opening /pro saves nothing), so their
 *  first answer starts one: the record, its reminder, the session cookie and Mia's opening line. */
async function requireVendor(): Promise<string> {
  const id = await currentVendor();
  if (id) return id;
  const created = await createVendor(deps());
  await startSession(created);
  await recordVendorMessage(db(), created, "mia", vendorOpeningLine(await getOnboarding(deps(), created), false));
  return created;
}

async function startSession(vendorId: string) {
  const jar = await cookies();
  await endVendorSession({ db: db(), clock: deps().clock }, jar.get(SESSION_COOKIE)?.value);
  const { token } = await createVendorSession({ db: db(), clock: deps().clock, config }, vendorId, (await headers()).get("user-agent") ?? undefined);
  jar.set(SESSION_COOKIE, token, cookieOpts());
}

/** A step with no stage shows no ribbon rather than breaking the page (the unit test catches it first). */
function safeStage(stepId: string): Stage | null {
  try {
    return stageFor(stepId);
  } catch {
    return null;
  }
}

/** `vendorId` null: a first-time visitor with nothing saved yet (the blank first screen). */
async function view(vendorId: string | null, state?: OnboardingState, extra: Partial<VendorView> = {}): Promise<VendorView> {
  const s = state ?? (vendorId ? await getOnboarding(deps(), vendorId) : blankOnboarding(config));
  const p = s.profile;
  const req = config.vendor_p0.requires.length + 1;
  const missing = missingBeforeSubmit(p, config).length;
  return {
    messages: vendorId ? dropRepeats(await vendorChatHistory(db(), vendorId)) : [{ from: "mia", text: vendorOpeningLine(s, false) }],
    step: s.step,
    nextMissing: s.nextMissing,
    progress: Math.max(0, Math.min(1, (req - missing) / req)),
    stage: safeStage(s.step.id),
    profile: {
      state: p.state,
      categories: p.categories.map((id) => ({ id, label: categoryLabel(id) })),
      specialties: p.specialties,
      contactName: p.contactName,
      businessName: p.businessName,
      displayName: p.displayName,
      bio: p.bio,
      city: p.city,
      phoneMasked: p.phone ? maskPhone(p.phone) : null,
      email: p.email,
      contactEmail: p.contactEmail,
      serviceArea: p.serviceArea,
      travelFeeRule: p.travelFeeRule,
      weekends: p.weekends,
      bakerPermit: p.bakerPermit,
      hasLink: p.hasLink,
      sourceChoice: p.sourceChoice,
      emailVerified: p.emailVerified,
    },
    packages: p.packages.map((k) => ({
      id: k.id,
      category: k.category,
      categoryLabel: categoryLabel(k.category),
      name: k.name,
      seatingExtraCents: k.seatingExtraCents ?? null,
      needsSeatingExtra: seatingNeedsExtra(p, k.category),
      includes: k.includes ?? null,
      price: describePrice(k, k.category),
      confirmed: k.confirmed,
      priceRule: k.priceRule,
      baseCents: k.baseCents ?? null,
      capKids: k.capKids ?? null,
      extraPerKidCents: k.extraPerKidCents ?? null,
      rateCents: k.rateCents ?? null,
      minHours: k.minHours ?? null,
    })),
    photos: p.photos.map((ph) => ({ id: ph.id, url: `/pro/media/${ph.id}`, needsCheck: !!ph.needsCheck })),
    photosEditable: !!vendorId && canEditPhotos(p.state),
    activityAges: activitiesToAge(p).map((a) => ({ ...a, ages: p.activityAges[a.key] })),
    agesEditable: !!vendorId && canEditPhotos(p.state),
    kidsSeating: p.categories.includes("activities") && p.kidsSeating ? { ...p.kidsSeating, words: describeSeating(p.kidsSeating) } : null,
    seatingEditable: !!vendorId && p.categories.includes("activities") && ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"].includes(p.state),
    terms: termsSummary(config),
    cities: config.vendor_onboarding.service_area_cities,
    ...(vendorId && s.step.id === "11" ? { inbox: await inboxFor(vendorId) } : {}),
    ...(testToolsOn() ? { testTools: true } : {}),
    ...extra,
  };
}

/** After a widget saves: Mia acknowledges it and asks the next question (or the reason it was refused shows). */
async function follow(vendorId: string, r: SaveResult, label: string, extra: Partial<VendorView> = {}): Promise<VendorView> {
  if (!r.ok) return view(vendorId, r, { error: r.reason, ...extra });
  try {
    await vendorChatTurn(db(), vendorId, label);
  } catch (err) {
    console.error("vendor chat turn failed", err);
    await recordVendorMessage(db(), vendorId, "me", label);
    await recordVendorMessage(db(), vendorId, "mia", (await getOnboarding(deps(), vendorId)).step.question);
  }
  return view(vendorId, undefined, extra);
}

// ---------- open and chat ----------

/** Open the vendor app: resume this device's profile, or show Mia's first question with nothing saved. */
export async function loadVendor(): Promise<VendorView> {
  const existing = await currentVendor();
  if (existing) {
    const [v] = await db().select({ lastActiveAt: vendors.lastActiveAt }).from(vendors).where(eq(vendors.id, existing));
    const s = await getOnboarding(deps(), existing);
    if (v && Date.now() - v.lastActiveAt.getTime() > RETURNING_AFTER_MS) {
      const line = returningLine(s.step.question, s.profile.contactName?.split(/\s+/)[0] ?? null, await vendorChatHistory(db(), existing, 1));
      if (line) await recordVendorMessage(db(), existing, "mia", line);
      await db().update(vendors).set({ lastActiveAt: new Date() }).where(eq(vendors.id, existing));
    }
    return view(existing, s);
  }
  return view(null, blankOnboarding(config));
}

/** Test builds only: put this draft aside, free its phone and email, and start a brand-new sign-up. */
export async function startOverAction(): Promise<VendorView> {
  if (!testToolsOn()) throw new Error("Start over is only in test builds.");
  const old = await currentVendor();
  if (old) await releaseTestVendor(db(), old, await ip());
  const jar = await cookies();
  await endVendorSession({ db: db(), clock: deps().clock }, jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  return view(null, blankOnboarding(config));
}

export async function sendVendorMessage(text: string): Promise<VendorView> {
  const id = await requireVendor();
  const clean = String(text ?? "").trim().slice(0, 1000);
  if (!clean) return view(id);
  try {
    await vendorChatTurn(db(), id, clean);
    return view(id);
  } catch (err) {
    console.error("vendor chat turn failed", err);
    return view(id, undefined, { error: "Mia couldn't answer just now. Please try again in a moment." });
  }
}

// ---------- answers ----------

export async function saveAnswers(answers: { field: string; value: unknown }[], label: string): Promise<VendorView> {
  const id = await requireVendor();
  let last: SaveResult | undefined;
  for (const a of (answers ?? []).slice(0, 6)) {
    last = await saveVendorField(deps(), id, String(a.field), a.value);
    if (!last.ok) break;
  }
  if (!last) return view(id);
  return follow(id, last, String(label).slice(0, 300));
}

/** Step 1: they tap Continue on what they bring to a party (Mia may have pre-picked some from their story). */
export async function confirmCategoriesAction(chips: string[], label: string): Promise<VendorView> {
  const id = await requireVendor();
  const r = await saveVendorField(deps(), id, "categories", (chips ?? []).map(String).slice(0, 8));
  if (!r.ok) return view(id, r, { error: r.reason });
  return follow(id, await setFlag(deps(), id, "categories_ok"), String(label).slice(0, 300));
}

/** Step 1b: Continue (or Not sure yet) on what they've done for one kind of work. */
export async function confirmSpecialtiesAction(chip: string, picked: string[], wantToTry: string[], label: string): Promise<VendorView> {
  const id = await requireVendor();
  const clean = (xs: string[]) => (xs ?? []).map(String).slice(0, 15);
  return follow(id, await confirmSpecialties(deps(), id, String(chip), clean(picked), clean(wantToTry)), String(label).slice(0, 300));
}

/** Step 1d (and "Activity ages" later): the ages for one activity, or null to skip it for now.
 *  `manage`: changed from the panel, so no Mia turn; the saved line shows as a notice. */
export async function saveActivityAgesAction(activity: string, ages: ActivityAges | null, label: string, manage = false): Promise<VendorView> {
  const id = await requireVendor();
  const clean = ages === null ? null : { safeMin: Number(ages?.safeMin), bestMin: Number(ages?.bestMin), bestMax: Number(ages?.bestMax) };
  if (manage) {
    // From the panel: the same door as My profile, so an approved pro's change waits for the team.
    const c = await changeProfile({ ...deps(), send: serverSenders(db()) }, id, { kind: "activity_ages", activity: String(activity).slice(0, 60), ages: clean });
    return view(id, undefined, c.ok ? { notice: c.notice ?? "Saved." } : { error: c.reason });
  }
  const r = await saveActivityAges(deps(), id, String(activity).slice(0, 60), clean);
  if (!r.ok) return view(id, r, { error: r.reason });
  return follow(id, r, String(label).slice(0, 300), r.notice ? { notice: r.notice } : {});
}

/** Step 4: the profile card, then "Looks good". */
export async function saveProfileAction(input: { displayName: string; businessName: string; bio: string }): Promise<VendorView> {
  const id = await requireVendor();
  const answers: [string, unknown][] = [
    ["display_name", String(input.displayName ?? "").trim()],
    ["business_name", String(input.businessName ?? "").trim() || null],
    ["bio", String(input.bio ?? "").trim()],
  ];
  for (const [field, value] of answers) {
    const r = await saveVendorField(deps(), id, field, value);
    if (!r.ok) return view(id, r, { error: r.reason });
  }
  return follow(id, await setFlag(deps(), id, "profile_ok"), "My profile looks good.");
}

/** Step 2 / 2w: their Instagram and/or Facebook page, or their website. */
export async function saveWorkLinksAction(input: { instagram?: string; facebook?: string; website?: string }): Promise<VendorView> {
  const id = await requireVendor();
  const clean = (v: unknown) => String(v ?? "").slice(0, 300);
  const links = { instagram: clean(input?.instagram), facebook: clean(input?.facebook), website: clean(input?.website) };
  const label = [links.instagram, links.facebook, links.website].filter((v) => v.trim()).join(" · ");
  return follow(id, await saveWorkLinks(deps(), id, links), label || "Here's my page.");
}

const WORK_ANSWERS = {
  no_social: "I don't have an Instagram or Facebook page.",
  no_website: "No website.",
  prices_on_website: "My prices are on my website.",
  ratecard_together: "Not yet. Let's make one together.",
} as const;

export async function answerWorkAction(answer: keyof typeof WORK_ANSWERS): Promise<VendorView> {
  const id = await requireVendor();
  if (!(answer in WORK_ANSWERS)) return view(id);
  return follow(id, await answerWorkStep(deps(), id, answer), WORK_ANSWERS[answer]);
}

export async function uploadRateCard(form: FormData): Promise<VendorView> {
  const id = await requireVendor();
  const file = form.get("file");
  if (!(file instanceof File)) return view(id, undefined, { error: "Please choose a photo or PDF of your rate card." });
  const r = await chooseSource(deps(), id, { choice: "ratecard", file: { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name } });
  return follow(id, r, "Here's my rate card.", r.ok ? { notice: r.notice ?? "Saved. The MastiPop team will read it; meanwhile, let's keep going." } : {});
}

/** Step 6: a rate card or flyer added while pricing. Mia lists its items as drafts to confirm (rentals, per config). */
export async function uploadPriceList(form: FormData): Promise<VendorView> {
  const id = await requireVendor();
  const file = form.get("file");
  if (!(file instanceof File)) return view(id, undefined, { error: "Please choose a photo or PDF of your rate card or flyer." });
  const r = await addPriceList(deps(), id, { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name });
  return view(id, r, r.ok ? (r.notice ? { notice: r.notice } : {}) : { error: r.reason });
}

export async function markDone(flag: "profile_ok" | "prices_done" | "photos_skipped", label: string): Promise<VendorView> {
  const id = await requireVendor();
  if (!["profile_ok", "prices_done", "photos_skipped"].includes(flag)) return view(id);
  return follow(id, await setFlag(deps(), id, flag), String(label).slice(0, 200));
}

// ---------- codes ----------

const SEND_ERRORS: Record<string, string> = {
  invalid_destination: "That doesn't look right. Please check it and try again.",
  rate_limited: "That's a lot of codes in a short time. Please wait a bit and try again.",
  send_failed: "I couldn't send a text to that number just now. Please check it and try again in a few minutes. The MastiPop team has been told.",
};

/** Sign-up texts off (pilot): save the mobile as typed; the founder confirms it with a call. */
export async function savePhoneAction(raw: string): Promise<VendorView> {
  const id = await requireVendor();
  return follow(id, await savePhone(deps(), id, String(raw ?? "").slice(0, 30)), "Here's my mobile number.");
}

export async function saveZelleAction(same: boolean, other?: string): Promise<VendorView> {
  const id = await requireVendor();
  const r = await saveZelle(deps(), id, { same: same === true, other: String(other ?? "").slice(0, 120) });
  return follow(id, r, same === true ? "Yes, my Zelle is my mobile number." : "Here's my Zelle.");
}

export async function sendCode(channel: CodeChannel, to: string): Promise<VendorView> {
  const id = await requireVendor();
  if (channel !== "sms" && channel !== "email") return view(id);
  const r = await sendVendorCode(authDeps(), { channel, to, ip: await ip(), purpose: "verify", vendorId: id });
  if (r.status === "locked") return view(id, undefined, { error: `Too many tries. Please wait ${r.minutes} minutes and try again.` });
  if (r.status !== "sent") return view(id, undefined, { error: SEND_ERRORS[r.status] });
  await logFunnel(db(), { sessionId: id, event: "otp_sent", props: { channel }, source: "server" });
  const shownAs = channel === "sms" ? maskPhone(r.destination) : r.destination;
  return view(id, undefined, { code: { channel, to: r.destination, shownAs }, ...(showCodes() && r.logCode ? { devCode: r.logCode } : {}) });
}

export async function verifyCode(channel: CodeChannel, to: string, code: string): Promise<VendorView> {
  const id = await requireVendor();
  const destination = normaliseDestination(channel, to);
  if (!destination) return view(id, undefined, { error: "Please ask for a new code." });
  const pending = { code: { channel, to: destination, shownAs: channel === "sms" ? maskPhone(destination) : destination } };
  let r: Awaited<ReturnType<typeof verifyVendorCode>>;
  try {
    r = await verifyVendorCode(authDeps(), { channel, to: destination, code: String(code ?? "").slice(0, 10) });
  } catch (err) {
    console.error("code check failed", (err as { status?: number }).status, (err as { code?: number }).code);
    return view(id, undefined, { ...pending, error: "I couldn't check that code just now. Please try again in a minute." });
  }
  if (r.status !== "verified") {
    await logFunnel(db(), { sessionId: id, event: "otp_failed", props: { channel, result: r.status }, source: "server" });
    const error =
      r.status === "locked"
        ? `Too many wrong codes. Please wait ${r.minutes} minutes and try again.`
        : r.status === "expired"
          ? "That code has expired. Tap Resend for a new one."
          : "That code isn't right. Please check it and try again.";
    return view(id, undefined, { ...pending, error });
  }
  await logFunnel(db(), { sessionId: id, event: "otp_verified", props: { channel }, source: "server" });
  if (r.vendorId && r.vendorId !== id) {
    if (channel === "email") return view(id, undefined, { error: "That email is already on another MastiPop profile. Please use a different one." });
    // This number already has a profile: carry on with that one.
    await startSession(r.vendorId);
    await recordVendorMessage(db(), r.vendorId, "mia", vendorOpeningLine(await getOnboarding(deps(), r.vendorId), true));
    return view(r.vendorId, undefined, { notice: "You already have a MastiPop profile, so I've opened it." });
  }
  const saved = await markVerified(deps(), id, channel, destination);
  return follow(id, saved, channel === "sms" ? "I confirmed my number." : "I confirmed my email.");
}

// ---------- rate card ----------

export async function savePackageAction(pkg: PackageSave): Promise<VendorView> {
  const id = await requireVendor();
  const r = await savePackage(deps(), id, pkg);
  return view(id, r, r.ok ? {} : { error: r.reason });
}

/** Step 1t (and the panel later): can they bring kids' tables and chairs, and does it cost more. */
export async function setKidsSeatingAction(input: { brings: boolean; costsMore?: boolean | null }, label: string, manage = false): Promise<VendorView> {
  const id = await requireVendor();
  const r = await setKidsSeating(deps(), id, { brings: input?.brings === true, costsMore: typeof input?.costsMore === "boolean" ? input.costsMore : null });
  if (manage || !r.ok) return view(id, r, r.ok ? { notice: "Saved." } : { error: r.reason });
  return follow(id, r, String(label).slice(0, 300));
}

/** The extra for kids' tables and chairs on one activity price (cents). */
export async function setSeatingExtraAction(packageId: string, cents: number): Promise<VendorView> {
  const id = await requireVendor();
  const r = await setSeatingExtra(deps(), id, String(packageId), cents);
  return view(id, r, r.ok ? {} : { error: r.reason });
}

export async function confirmPackageAction(packageId: string): Promise<VendorView> {
  const id = await requireVendor();
  const r = await confirmPackage(deps(), id, String(packageId));
  return view(id, r, r.ok ? {} : { error: r.reason });
}

export async function removePackageAction(packageId: string): Promise<VendorView> {
  const id = await requireVendor();
  return view(id, await removePackage(deps(), id, String(packageId)));
}

// ---------- photos and documents ----------

export async function uploadPhotos(form: FormData): Promise<VendorView> {
  const id = await requireVendor();
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const ownWork = form.get("own_work") === "on";
  if (!files.length) return view(id, undefined, { error: "Please choose at least one photo." });
  let last: SaveResult | undefined;
  const errors: string[] = [];
  for (const f of files.slice(0, 12)) {
    last = await addPhoto(deps(), id, { bytes: new Uint8Array(await f.arrayBuffer()), ownWork });
    if (!last.ok) errors.push(last.reason);
    if (!ownWork) break;
  }
  const before = last!;
  if (errors.length && !before.ok && errors.length === files.length) return view(id, before, { error: errors[0] });
  const extra: Partial<VendorView> = { ...(errors.length ? { error: errors[0] } : {}), ...(before.ok && before.notice ? { notice: before.notice } : {}) };
  // From "Your photos" (any step, or after submitting): just show the photos, Mia stays quiet.
  if (form.get("manage") === "1") return view(id, before, extra);
  // Only nudge Mia once the photo step is done; otherwise just show the photos.
  if (before.step.id !== "5") return follow(id, { ...before, ok: true }, `I added ${files.length} photo${files.length > 1 ? "s" : ""}.`, extra);
  return view(id, before, extra);
}

export async function removePhotoAction(photoId: string): Promise<VendorView> {
  const id = await requireVendor();
  const r = await removePhoto(deps(), id, String(photoId));
  return view(id, r, r.ok ? (r.notice ? { notice: r.notice } : {}) : { error: r.reason });
}

export async function uploadDocument(form: FormData): Promise<VendorView> {
  const id = await requireVendor();
  const kind = String(form.get("kind")) as DocumentKind;
  const file = form.get("file");
  if (!["cfo_class_a", "cfo_class_b", "retail_permit", "insurance"].includes(kind) || !(file instanceof File)) return view(id, undefined, { error: "Please choose a photo or PDF." });
  const r = await addDocument(deps(), id, { kind, bytes: new Uint8Array(await file.arrayBuffer()) });
  return follow(id, r, kind === "insurance" ? "I added my insurance certificate." : "I added a photo of my permit.");
}

// ---------- talking with the MastiPop team (review) ----------

async function inboxFor(vendorId: string): Promise<NonNullable<VendorView["inbox"]>> {
  const box = await proInbox(db(), vendorId);
  return { lastQuestion: box.lastQuestion, thread: box.thread.map((t) => ({ id: t.id, fromTeam: t.fromTeam, body: t.body, atText: friendlyLocal(t.at, config) })) };
}

/** The pro answers the team in the app: words, and a photo or PDF if they like. */
export async function replyToTeam(form: FormData): Promise<VendorView> {
  const id = await requireVendor();
  const text = String(form.get("text") ?? "");
  const file = form.get("file");
  let documentId: string | undefined;
  if (file instanceof File && file.size > 0) {
    const a = await attachReplyFile({ db: db(), config, media: vendorMedia() }, id, new Uint8Array(await file.arrayBuffer()));
    if (!a.ok) return view(id, undefined, { error: a.reason });
    documentId = a.documentId;
  }
  const r = await proReply({ db: db(), clock: systemClock, config, send: serverSenders(db()) }, { vendorId: id, text, documentId });
  if (!r.ok) return view(id, undefined, { error: r.reason });
  return view(id, undefined, { notice: "Sent to the MastiPop team. I'll let you know when they've looked." });
}

// ---------- taps ----------

export async function confirmTicksAction(age: boolean, channel: "sms" | "whatsapp"): Promise<VendorView> {
  const id = await requireVendor();
  const ch = channel === "sms" || channel === "whatsapp" ? channel : null;
  return follow(id, await confirmTicks(deps(), id, { age: age === true, channel: ch }), `Done: I'm 18 or older, and ${ch === "whatsapp" ? "WhatsApp" : "text messages"} work best for me.`);
}

export async function agreeAction(): Promise<VendorView> {
  const id = await requireVendor();
  return follow(id, await agreeTerms(deps(), id), "I agree to the partner terms.");
}

export async function submitAction(): Promise<VendorView> {
  const id = await requireVendor();
  const r = await submitForReview(deps(), id);
  if (!r.ok) return view(id, r, { error: r.reason });
  await recordVendorMessage(db(), id, "me", "Submit for review.");
  await recordVendorMessage(db(), id, "mia", r.step.question);
  return view(id, r);
}

// ---------- sign-in (flow 06) ----------

export interface SignInView {
  stage: "contact" | "code";
  contact?: string;
  channel?: CodeChannel;
  shownAs?: string;
  devCode?: string;
  error?: string;
  done?: boolean;
}

function channelFor(contact: string): CodeChannel {
  return contact.includes("@") ? "email" : "sms";
}

export async function startSignIn(contact: string): Promise<SignInView> {
  const raw = String(contact ?? "").trim().slice(0, 200);
  const channel = channelFor(raw);
  const r = await sendVendorCode(authDeps(), { channel, to: raw, ip: await ip(), purpose: "signin" });
  if (r.status === "invalid_destination") return { stage: "contact", contact: raw, error: "Please enter a mobile number or an email address." };
  if (r.status === "rate_limited") return { stage: "contact", contact: raw, error: SEND_ERRORS.rate_limited };
  if (r.status === "locked") return { stage: "contact", contact: raw, error: `Too many tries. Please wait ${r.minutes} minutes and try again.` };
  if (r.status === "send_failed") return { stage: "contact", contact: raw, error: "I couldn't send a text to that number just now. Please try your email instead, or try again in a few minutes." };
  return {
    stage: "code",
    contact: r.destination,
    channel,
    shownAs: channel === "sms" ? maskPhone(r.destination) : r.destination,
    ...(showCodes() && r.logCode ? { devCode: r.logCode } : {}),
  };
}

export async function finishSignIn(contact: string, code: string): Promise<SignInView> {
  const channel = channelFor(String(contact));
  const destination = normaliseDestination(channel, String(contact)) ?? "";
  const shownAs = channel === "sms" ? maskPhone(destination) : destination;
  let r: Awaited<ReturnType<typeof verifyVendorCode>>;
  try {
    r = await verifyVendorCode(authDeps(), { channel, to: destination, code: String(code ?? "").slice(0, 10) });
  } catch (err) {
    console.error("code check failed", (err as { status?: number }).status, (err as { code?: number }).code);
    return { stage: "code", contact: destination, channel, shownAs, error: "I couldn't check that code just now. Please try again in a minute." };
  }
  if (r.status === "locked") return { stage: "code", contact: destination, channel, shownAs, error: `Too many wrong codes. Please wait ${r.minutes} minutes and try again.` };
  if (r.status === "expired") return { stage: "code", contact: destination, channel, shownAs, error: "That code has expired. Tap Resend for a new one." };
  if (r.status !== "verified") return { stage: "code", contact: destination, channel, shownAs, error: "That code isn't right. Please check it and try again." };
  let vendorId = r.vendorId;
  // A draft that gave this email at step 0e (on another device): the code proves it's theirs.
  if (!vendorId && channel === "email") {
    const draft = await draftForEmail(db(), destination);
    if (draft) {
      await markVerified(deps(), draft, "email", destination);
      vendorId = draft;
    }
  }
  // No account yet: the code proved the number or email, so a new profile starts with it confirmed.
  if (!vendorId) {
    vendorId = await createVendor(deps());
    await markVerified(deps(), vendorId, channel, destination);
    await recordVendorMessage(db(), vendorId, "mia", (await getOnboarding(deps(), vendorId)).step.question);
  }
  await startSession(vendorId);
  await logFunnel(db(), { sessionId: vendorId, event: "otp_verified", props: { channel }, source: "server" });
  return { stage: "code", done: true };
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  await endVendorSession({ db: db(), clock: deps().clock }, jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
}

// ---------- My profile (flow 05 "My profile") ----------

export interface ProfilePage {
  view: VendorView;
  /** When a change goes live: right away, right away and noted, or after the team's check. */
  mode: EditMode;
  /** Changes waiting for the team, with what clients see now. */
  waiting: { id: string; kind: string; target: string; label: string; now: string; was: string; atText: string }[];
  /** The team's answers in the last 30 days, newest first. */
  decided: { id: string; label: string; approved: boolean; note: string | null; atText: string }[];
  wantToTry: Record<string, string[]>;
  eventsDone: string[];
  links: { kind: string; url: string }[];
  error?: string;
  notice?: string;
}

async function profilePage(vendorId: string, extra: { error?: string; notice?: string } = {}): Promise<ProfilePage> {
  const p = await loadProfile(db(), vendorId);
  const [v] = await db().select({ removedAt: vendors.removedAt }).from(vendors).where(eq(vendors.id, vendorId));
  const now = deps().clock.now();
  return {
    view: await view(vendorId),
    mode: editMode(p.state, !!v?.removedAt),
    waiting: (await pendingChanges(db(), vendorId)).map((w) => ({ id: w.id, kind: w.kind, target: w.target, label: w.label, now: w.now, was: w.was, atText: friendlyLocal(w.at, config) })),
    decided: (await recentDecisions(db(), vendorId, now)).map((d) => ({ id: d.id, label: d.label, approved: d.state === "APPROVED", note: d.note, atText: friendlyLocal(d.decidedAt ?? d.at, config) })),
    wantToTry: p.wantToTry,
    eventsDone: p.eventsDone ?? [],
    links: p.links.map((l) => ({ kind: l.kind, url: l.url })),
    ...extra,
  };
}

/** My profile for the pro on this device; null when this device has no profile yet (nothing is made). */
export async function loadMyProfile(): Promise<ProfilePage | null> {
  const id = await currentVendor();
  return id ? profilePage(id) : null;
}

/** One change from My profile. Code checks it; once approved it waits for the team (hard rules 2, 11). */
export async function changeProfileAction(raw: unknown): Promise<ProfilePage | null> {
  const id = await currentVendor();
  if (!id) return null;
  const change = parseChange(raw);
  if (!change) return profilePage(id, { error: "That change didn't come through. Please try again." });
  const r = await changeProfile({ ...deps(), send: serverSenders(db()) }, id, change);
  return profilePage(id, r.ok ? { notice: r.notice ?? "Saved." } : { error: r.reason });
}

export async function withdrawChangeAction(editId: string): Promise<ProfilePage | null> {
  const id = await currentVendor();
  if (!id) return null;
  if (!/^[0-9a-f-]{36}$/.test(String(editId))) return profilePage(id, { error: "That change isn't waiting any more." });
  const r = await withdrawChange(deps(), id, String(editId));
  return profilePage(id, r.ok ? { notice: r.notice } : { error: r.reason });
}
