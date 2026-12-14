// The founder's New pros board (flow 09 "Vendor approvals", slice 3 part). Pros who signed up in the
// app, with dates and state; Approve, Decline, Ask for more, and Page confirmed. Every state change
// goes through transition() with the founder as actor. Messages reach the pro the way they chose at
// sign-up (text or WhatsApp) and by email when they've confirmed one. The founder's words are the
// founder's; a pro's reply is data, shown to the founder and never acted on by code.
import { activitiesToAge, describeAges } from "@/vendor/activity-ages";
import { describeSeating } from "@/vendor/kids-seating";
import { and, asc, desc, eq, inArray, isNotNull, isNull, not, sql } from "drizzle-orm";
import type { Senders } from "@/adapters";
import { opsEmails } from "@/auth/ops";
import { config as defaultConfig, type Config } from "@/config";
import type { Database } from "@/db";
import { portfolioItems, prevettingReports, vendorDocuments, vendorReviewNotes, vendorSources, vendors } from "@/db/schema";
import { SITE_URL } from "@/site";
import { transition } from "@/state/transition";
import { localDate, longDate, shiftMonths, type Clock } from "@/time";
import { categoryLabel } from "@/vendor/categories";
import { loadProfile } from "@/vendor/load";
import { sniffType, type MediaStore } from "@/vendor/media";
import { describePrice } from "@/vendor/rate-card";
import { nextVendorStep, STEP_NEEDS } from "@/vendor/steps";
import { pendingChanges, pendingCounts, type EditView } from "@/vendor/profile-edits";
import { isBlankDraft } from "./blank-drafts";
import { presetById, presetTemplate } from "./presets";
import { randomUUID } from "node:crypto";

export type ReviewDeps = { db: Database; clock: Clock; config: Config; send: Senders };
export type Result = { ok: true } | { ok: false; reason: string };
const MAX_TEXT = 2000;

export type ReviewRow = {
  id: string;
  name: string;
  business: string | null;
  city: string | null;
  areas: string[];
  state: string;
  channel: "sms" | "whatsapp" | null;
  signedUpAt: Date;
  submittedAt: Date | null;
  lastActiveAt: Date;
  /** The pro wrote last, so it's the founder's turn. */
  proWroteLast: boolean;
  /** Founder-only: their email, confirmed or as given early (step 0e), so drop-offs can be reached. */
  email: string | null;
  /** Still signing up: the next thing they haven't done yet, in a few words. */
  stoppedAt: string | null;
  /** Approved pros: profile changes and new photos waiting for the founder's check. */
  toCheck: number;
};

/** Pros who signed up in the app: not sample pros, not pilot pros added from the workbook. */
export async function reviewList(db: Database, cfg: Config = defaultConfig): Promise<ReviewRow[]> {
  const rows = await db
    .select({
      id: vendors.id,
      contactName: vendors.contactName,
      displayName: vendors.displayName,
      business: vendors.businessName,
      city: vendors.city,
      categories: vendors.categories,
      state: vendors.onboardingState,
      channel: vendors.contactChannel,
      signedUpAt: vendors.createdAt,
      submittedAt: vendors.submittedAt,
      lastActiveAt: vendors.lastActiveAt,
      email: vendors.email,
      contactEmail: vendors.contactEmail,
      lastAuthor: sql<string | null>`(select n.author from vendor_review_notes n where n.vendor_id = "vendors"."id" order by n.created_at desc limit 1)`,
    })
    .from(vendors)
    // Not blank drafts: a /pro visit nobody answered isn't a sign-up (see ops/blank-drafts.ts).
    .where(and(eq(vendors.sample, false), isNull(vendors.sheetId), eq(vendors.testData, false), isNull(vendors.removedAt), not(isBlankDraft)))
    .orderBy(desc(vendors.createdAt));
  const SIGNING_UP = ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"];
  const stopped = async (id: string) => {
    const p = await loadProfile(db, id);
    return p.submitted || p.waitlisted ? null : STEP_NEEDS[nextVendorStep(p, cfg).id];
  };
  const changes = await pendingCounts(db);
  const photos = await db
    .select({ vendorId: portfolioItems.vendorId, n: sql<number>`count(*)::int` })
    .from(portfolioItems)
    .where(and(isNotNull(portfolioItems.needsCheckAt), isNull(portfolioItems.removedAt)))
    .groupBy(portfolioItems.vendorId);
  const photosWaiting = new Map(photos.map((x) => [x.vendorId, x.n]));
  return Promise.all(rows.map(async (r) => ({
    id: r.id,
    name: r.contactName ?? r.displayName ?? "No name yet",
    business: r.business,
    city: r.city,
    areas: r.categories.map(categoryLabel),
    state: r.state,
    channel: r.channel,
    signedUpAt: r.signedUpAt,
    submittedAt: r.submittedAt,
    lastActiveAt: r.lastActiveAt,
    proWroteLast: r.lastAuthor === "pro",
    email: r.email ?? r.contactEmail,
    stoppedAt: SIGNING_UP.includes(r.state) ? await stopped(r.id) : null,
    toCheck: (changes.get(r.id) ?? 0) + (photosWaiting.get(r.id) ?? 0),
  })));
}

export type ThreadNote = { id: string; at: Date; author: "founder" | "pro"; authorEmail: string | null; kind: string; body: string; documentId: string | null; sentVia: string[] };

export async function proReviewThread(db: Database, vendorId: string): Promise<ThreadNote[]> {
  const rows = await db.select().from(vendorReviewNotes).where(eq(vendorReviewNotes.vendorId, vendorId)).orderBy(asc(vendorReviewNotes.createdAt));
  return rows.map((r) => ({ id: r.id, at: r.createdAt, author: r.author, authorEmail: r.authorEmail, kind: r.kind, body: r.body, documentId: r.documentId, sentVia: r.sentVia }));
}

export type ReviewDetail = {
  id: string;
  state: string;
  name: string;
  legalName: string | null;
  business: string | null;
  displayName: string | null;
  city: string | null;
  homeZip: string | null;
  phone: string | null;
  phoneConfirmed: boolean;
  zelle: string | null;
  foundingUntil: string | null;
  email: string | null;
  channel: "sms" | "whatsapp" | null;
  signedUpAt: Date;
  submittedAt: Date | null;
  experience: string | null;
  story: string | null;
  bio: string | null;
  areas: string[];
  serviceCities: string[];
  weekends: { sat: boolean; sun: boolean } | null;
  bakerPermit: string | null;
  prices: { area: string; name: string; price: string; confirmed: boolean }[];
  photoIds: string[];
  /** Added after approval, waiting for the founder's check before clients see them. */
  photosToCheck: string[];
  /** Step 1d: each activity they run with its ages, in words ("Not given" when skipped or not asked yet). */
  activityAges: { activity: string; ages: string }[];
  /** Step 1t, in words; null when they don't do activities. Prices show both amounts. */
  kidsSeating: string | null;
  /** Changes an approved pro made to their profile, waiting for Approve or Not approved. */
  changes: EditView[];
  documents: { id: string; kind: string }[];
  sources: { id: string; kind: string; url: string | null; ownerChecked: boolean; ownerCheckedBy: string | null }[];
  report: { overall: string; at: Date; checks: { name: string; result: string; evidence: string }[] } | null;
  thread: ThreadNote[];
};

export async function reviewDetail(db: Database, vendorId: string): Promise<ReviewDetail | null> {
  const [v] = await db.select().from(vendors).where(and(eq(vendors.id, vendorId), eq(vendors.sample, false), isNull(vendors.sheetId), isNull(vendors.removedAt)));
  if (!v) return null;
  const p = await loadProfile(db, vendorId);
  const [report] = await db.select().from(prevettingReports).where(eq(prevettingReports.vendorId, vendorId)).orderBy(desc(prevettingReports.createdAt)).limit(1);
  const sources = await db.select().from(vendorSources).where(eq(vendorSources.vendorId, vendorId)).orderBy(asc(vendorSources.createdAt));
  const docs = await db.select({ id: vendorDocuments.id, kind: vendorDocuments.kind }).from(vendorDocuments).where(eq(vendorDocuments.vendorId, vendorId)).orderBy(asc(vendorDocuments.createdAt));
  const photos = await db
    .select({ id: portfolioItems.id, needsCheckAt: portfolioItems.needsCheckAt })
    .from(portfolioItems)
    .where(and(eq(portfolioItems.vendorId, vendorId), isNull(portfolioItems.removedAt)))
    .orderBy(asc(portfolioItems.createdAt));
  return {
    id: v.id,
    state: v.onboardingState,
    name: v.contactName ?? v.displayName ?? "No name yet",
    legalName: v.legalName,
    business: v.businessName,
    displayName: v.displayName,
    city: v.city,
    homeZip: v.homeZip,
    phone: v.phone,
    phoneConfirmed: !!v.phoneVerifiedAt,
    zelle: v.zelle,
    foundingUntil: v.foundingUntil ?? null,
    email: v.email,
    channel: v.contactChannel,
    signedUpAt: v.createdAt,
    submittedAt: v.submittedAt,
    experience: p.experience,
    story: p.story,
    bio: v.bio,
    areas: v.categories.map(categoryLabel),
    serviceCities: p.serviceArea?.cities ?? [],
    weekends: p.weekends,
    bakerPermit: v.bakerPermit,
    prices: p.packages.map((k) => ({ area: categoryLabel(k.category), name: k.name, price: describePrice(k, k.category), confirmed: k.confirmed })),
    photoIds: photos.map((ph) => ph.id),
    photosToCheck: photos.filter((ph) => ph.needsCheckAt).map((ph) => ph.id),
    activityAges: activitiesToAge(p).map((a) => {
      const ages = p.activityAges[a.key];
      return { activity: a.label, ages: ages ? describeAges(ages) : "Not given" };
    }),
    kidsSeating: p.categories.includes("activities") ? describeSeating(p.kidsSeating) : null,
    changes: await pendingChanges(db, vendorId),
    documents: docs,
    sources: sources
      .filter((s) => ["instagram", "facebook", "website"].includes(s.kind))
      .map((s) => ({ id: s.id, kind: s.kind, url: s.urlOrFile, ownerChecked: !!s.ownerCheckedAt, ownerCheckedBy: s.ownerCheckedBy })),
    report: report ? { overall: report.overall, at: report.createdAt, checks: report.checks } : null,
    thread: await proReviewThread(db, vendorId),
  };
}

// ---------- messages to the pro ----------

type Template = "pro_review_question" | "pro_review_message" | "pro_approved" | "pro_declined" | `pro_ask_${string}`;

function words(template: Template, first: string, text: string | null): { subject: string; body: string } {
  const hi = `Hi ${first}, it's Mia from MastiPop.`;
  // Sign-in first: on a phone with no session, /pro would start a brand-new sign-up.
  const link = `${SITE_URL}/pro/signin`;
  if (template.startsWith("pro_ask_")) {
    return { subject: "A question about your MastiPop profile", body: `${hi} ${text} You can answer here: ${link}` };
  }
  switch (template as Exclude<Template, `pro_ask_${string}`>) {
    case "pro_review_question":
      return { subject: "A question about your MastiPop profile", body: `${hi} The team has a question about your profile: "${text}" You can answer here: ${link}` };
    case "pro_review_message":
      return { subject: "A message from MastiPop", body: `${hi} A message from the team: "${text}" You can reply here: ${link}` };
    case "pro_approved":
      return {
        subject: "You're approved on MastiPop",
        body: `${hi} Great news: your profile is approved and you're live.${text ? ` ${text}` : ""} I'll message you when a party fits. ${link}`,
      };
    case "pro_declined":
      return {
        subject: "Your MastiPop profile",
        body: `${hi} Thank you for taking the time to apply. We can't add your profile right now.${text ? ` ${text}` : ""} We'd love to hear from you again later.`,
      };
  }
}

/** Text or WhatsApp, as they chose, plus email when confirmed. Returns the channels used. */
async function tellPro(deps: ReviewDeps, vendorId: string, template: Template, text: string | null): Promise<string[]> {
  const [v] = await deps.db
    .select({ contactName: vendors.contactName, phone: vendors.phone, phoneOk: vendors.phoneVerifiedAt, email: vendors.email, emailOk: vendors.emailVerifiedAt, channel: vendors.contactChannel })
    .from(vendors)
    .where(eq(vendors.id, vendorId));
  const first = v.contactName?.split(/\s+/)[0] ?? "there";
  const { subject, body } = words(template, first, text);
  const via: string[] = [];
  if (v.phone && v.phoneOk) {
    if (v.channel === "whatsapp") await deps.send.whatsapp({ to: v.phone, template, body });
    else await deps.send.sms({ to: v.phone, template, body });
    via.push(v.channel === "whatsapp" ? "whatsapp" : "sms");
  }
  if (v.email && v.emailOk) {
    await deps.send.email({ to: v.email, template, subject, body });
    via.push("email");
  }
  return via;
}

async function current(db: Database, vendorId: string) {
  const [v] = await db
    .select({ state: vendors.onboardingState, version: vendors.version })
    .from(vendors)
    .where(and(eq(vendors.id, vendorId), eq(vendors.sample, false), isNull(vendors.sheetId), isNull(vendors.removedAt)));
  return v ?? null;
}

const clean = (t: string | null | undefined) => String(t ?? "").trim().slice(0, MAX_TEXT);

/** Ask with a ready-made message (presetId, always allowed on WhatsApp) or in the founder's own words. */
export async function askPro(deps: ReviewDeps, input: { vendorId: string; actor: string; text?: string; presetId?: string }): Promise<Result> {
  const preset = input.presetId ? presetById(input.presetId) : null;
  if (input.presetId && !preset) return { ok: false, reason: "That message isn't on the list." };
  const text = preset ? preset.text : clean(input.text);
  if (!text) return { ok: false, reason: "Please pick a message or write your own." };
  const v = await current(deps.db, input.vendorId);
  if (!v) return { ok: false, reason: "That pro isn't on the board." };
  // In review: the question puts them in Needs info. Any other time it's just a message.
  const asking = v.state === "IN_REVIEW" || v.state === "NEEDS_INFO";
  if (v.state === "IN_REVIEW") {
    await transition(deps.db, { entity: "vendor", id: input.vendorId, to: "NEEDS_INFO", actor: "founder", expectedVersion: v.version, reason: text.slice(0, 200) });
  }
  const template: Template = preset ? presetTemplate(preset.id) as Template : asking ? "pro_review_question" : "pro_review_message";
  const sentVia = await tellPro(deps, input.vendorId, template, text);
  await deps.db.insert(vendorReviewNotes).values({ vendorId: input.vendorId, author: "founder", authorEmail: input.actor, kind: asking ? "question" : "message", body: text, sentVia, createdAt: deps.clock.now() });
  return { ok: true };
}

export async function approvePro(deps: ReviewDeps, input: { vendorId: string; actor: string; note?: string }): Promise<Result> {
  const v = await current(deps.db, input.vendorId);
  if (!v) return { ok: false, reason: "That pro isn't on the board." };
  if (v.state !== "IN_REVIEW") {
    return { ok: false, reason: v.state === "NEEDS_INFO" ? "You've asked them something. Approve once they reply." : "Only a profile waiting for review can be approved." };
  }
  const note = clean(input.note) || null;
  await transition(deps.db, { entity: "vendor", id: input.vendorId, to: "APPROVED", actor: "founder", expectedVersion: v.version, reason: note ?? "approved" });
  const founding = await grantFounding(deps, input.vendorId);
  const said = founding
    ? `You're one of our founding pros: MastiPop keeps ${deps.config.founding_pros.commission_pct}% of your price on parties booked until ${longDate(founding)}. Thank you for your honest feedback along the way.`
    : null;
  const sentVia = await tellPro(deps, input.vendorId, "pro_approved", [said, note].filter(Boolean).join(" ") || null);
  await deps.db.insert(vendorReviewNotes).values({ vendorId: input.vendorId, author: "founder", authorEmail: input.actor, kind: "approved", body: note ?? "Approved", sentVia, createdAt: deps.clock.now() });
  return { ok: true };
}

/** A photo a live pro added: the founder looked and it's their own work, so clients may see it. */
export async function photoLooksFine(deps: ReviewDeps, input: { vendorId: string; photoId: string; actor: string }): Promise<Result> {
  const r = await deps.db
    .update(portfolioItems)
    .set({ needsCheckAt: null })
    .where(and(eq(portfolioItems.id, input.photoId), eq(portfolioItems.vendorId, input.vendorId), isNotNull(portfolioItems.needsCheckAt)))
    .returning({ id: portfolioItems.id });
  return r.length ? { ok: true } : { ok: false, reason: "That photo isn't waiting for a check." };
}

/**
 * A photo a live pro added that the founder won't show: the row and the file go, and the pro's thread
 * says why in the founder's words. Only photos still waiting for a check, so live ones aren't touched.
 */
export async function photoNotApproved(
  deps: Pick<ReviewDeps, "db" | "clock"> & { media: MediaStore },
  input: { vendorId: string; photoId: string; actor: string; note?: string },
): Promise<Result> {
  const note = clean(input.note);
  if (!note) return { ok: false, reason: "Add a short note so the pro knows why." };
  const [gone] = await deps.db
    .delete(portfolioItems)
    .where(and(eq(portfolioItems.id, input.photoId), eq(portfolioItems.vendorId, input.vendorId), isNotNull(portfolioItems.needsCheckAt)))
    .returning({ path: portfolioItems.storagePath });
  if (!gone) return { ok: false, reason: "That photo isn't waiting for a check." };
  await deps.media.remove([gone.path]);
  await deps.db.insert(vendorReviewNotes).values({ vendorId: input.vendorId, author: "founder", authorEmail: input.actor, kind: "change_decided", body: `A new photo wasn't approved, so it's been removed. ${note}`, createdAt: deps.clock.now() });
  return { ok: true };
}

/**
 * Founding pros: while the offer is on and spots remain, an approved pro keeps their whole price for
 * founding_pros.months. A lock makes two approvals at once take spots one after the other.
 */
async function grantFounding(deps: ReviewDeps, vendorId: string): Promise<string | null> {
  const f = deps.config.founding_pros;
  if (!f.enabled) return null;
  const until = shiftMonths(localDate(deps.clock.now(), deps.config), f.months);
  return deps.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('founding_pros'))`);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(vendors).where(isNotNull(vendors.foundingUntil));
    if (n >= f.limit) return null;
    const r = await tx
      .update(vendors)
      .set({ foundingUntil: until })
      .where(and(eq(vendors.id, vendorId), isNull(vendors.foundingUntil)))
      .returning({ id: vendors.id });
    return r.length ? until : null;
  });
}

export async function declinePro(deps: ReviewDeps, input: { vendorId: string; actor: string; note?: string }): Promise<Result> {
  const v = await current(deps.db, input.vendorId);
  if (!v) return { ok: false, reason: "That pro isn't on the board." };
  if (v.state !== "IN_REVIEW") return { ok: false, reason: "Only a profile waiting for review can be declined." };
  const note = clean(input.note) || null;
  await transition(deps.db, { entity: "vendor", id: input.vendorId, to: "DECLINED", actor: "founder", expectedVersion: v.version, reason: note ?? "declined" });
  const sentVia = await tellPro(deps, input.vendorId, "pro_declined", note);
  await deps.db.insert(vendorReviewNotes).values({ vendorId: input.vendorId, author: "founder", authorEmail: input.actor, kind: "declined", body: note ?? "Declined", sentVia, createdAt: deps.clock.now() });
  return { ok: true };
}

export async function confirmPage(deps: Pick<ReviewDeps, "db" | "clock">, input: { sourceId: string; actor: string }): Promise<Result> {
  const r = await deps.db
    .update(vendorSources)
    .set({ ownerCheckedAt: deps.clock.now(), ownerCheckedBy: input.actor })
    .where(and(eq(vendorSources.id, input.sourceId), inArray(vendorSources.kind, ["instagram", "facebook", "website"])))
    .returning({ id: vendorSources.id });
  return r.length ? { ok: true } : { ok: false, reason: "That page wasn't found." };
}

/** The founder called the pro and the number is theirs. Texts and phone sign-in then work for it. */
export async function confirmPhoneByCall(deps: Pick<ReviewDeps, "db" | "clock">, input: { vendorId: string; actor: string }): Promise<Result> {
  const r = await deps.db
    .update(vendors)
    .set({ phoneVerifiedAt: deps.clock.now() })
    .where(and(eq(vendors.id, input.vendorId), eq(vendors.sample, false), isNull(vendors.sheetId), isNull(vendors.phoneVerifiedAt), sql`${vendors.phone} is not null`))
    .returning({ id: vendors.id });
  return r.length ? { ok: true } : { ok: false, reason: "There's no unconfirmed number to confirm." };
}

// ---------- the pro's side ----------

/** What the pro sees in the app: the team's latest question while they're in Needs info, and the thread. */
export async function proInbox(db: Database, vendorId: string) {
  const thread = await proReviewThread(db, vendorId);
  const lastQuestion = [...thread].reverse().find((t) => t.author === "founder" && (t.kind === "question" || t.kind === "message")) ?? null;
  return { thread: thread.map((t) => ({ id: t.id, at: t.at, fromTeam: t.author === "founder", body: t.body, kind: t.kind })), lastQuestion: lastQuestion?.body ?? null };
}

/** A photo or PDF the pro adds to their answer: stored privately, like their permit. */
export async function attachReplyFile(deps: { db: Database; config: Config; media: MediaStore }, vendorId: string, bytes: Uint8Array): Promise<{ ok: true; documentId: string } | { ok: false; reason: string }> {
  if (bytes.byteLength > deps.config.vendor_onboarding.photo_max_bytes) return { ok: false, reason: "That file is too big. Please try a smaller one." };
  const type = sniffType(bytes);
  if (!type) return { ok: false, reason: "That file type doesn't work. A photo or a PDF is best." };
  const path = `${vendorId}/documents/${randomUUID()}`;
  await deps.media.put(path, bytes, type);
  const [d] = await deps.db.insert(vendorDocuments).values({ vendorId, kind: "other", storagePath: path, contentType: type }).returning({ id: vendorDocuments.id });
  return { ok: true, documentId: d.id };
}

/** The pro answers in the app. From Needs info, this sends them back to review; the founder gets an email. */
export async function proReply(deps: ReviewDeps, input: { vendorId: string; text: string; documentId?: string }): Promise<Result> {
  const text = clean(input.text);
  if (!text && !input.documentId) return { ok: false, reason: "Please write your answer, or add a file." };
  const [v] = await deps.db
    .select({ state: vendors.onboardingState, version: vendors.version, name: vendors.contactName })
    .from(vendors)
    .where(eq(vendors.id, input.vendorId));
  if (!v) return { ok: false, reason: "Your session has ended. Please reload the page." };
  await deps.db.insert(vendorReviewNotes).values({
    vendorId: input.vendorId,
    author: "pro",
    kind: "reply",
    body: text || "(a file)",
    documentId: input.documentId ?? null,
    createdAt: deps.clock.now(),
  });
  if (v.state === "NEEDS_INFO") {
    await transition(deps.db, { entity: "vendor", id: input.vendorId, to: "IN_REVIEW", actor: "vendor", expectedVersion: v.version, reason: "pro replied" });
  }
  const body = `${v.name ?? "A pro"} replied on MastiPop: "${text || "(sent a file)"}" Open their profile: ${SITE_URL}/ops/review/${input.vendorId}`;
  for (const to of opsEmails()) await deps.send.email({ to, template: "pro_replied", subject: `${v.name ?? "A pro"} replied`, body });
  return { ok: true };
}
