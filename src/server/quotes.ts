// Flow 10 part 2 (quotes first, principal model, fixed-price ask from 2026-12-20): after the family
// confirms, Mia matches their pictures to the closest setup on each eligible pro's own price list, and
// pros whose price is within the family's agreed price (up to quotes.max_pros_per_category) are asked
// "New job for $X on <day>. Are you available?". Pros answer by tap on /pro/quote/<id>: can they
// recreate it, what would change (Mia sorts small or large), then "Yes, it all works". Reminders,
// expiry and the 48-hour release are scheduled_jobs timers; the founder sees every answer in review.
// Scoped views (hard rule 5): pros never see the family's budget, existing quotes, name or contact.
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { Senders } from "@/adapters";
import { createVendorLink } from "@/auth/vendor";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, inspirationPhotos, quoteItems, quoteRequests, vendors, vendorServices, type OfferSize } from "@/db/schema";
import { cityForZip } from "@/geo/zip-city";
import { PHOTO_AREAS, type Brief, type PhotoArea } from "@/intake/fields";
import { scheduleJob, type JobHandler } from "@/jobs";
import { AREA_TO_SERVICE } from "@/package/areas";
import { candidatesFor, type PricedOption } from "@/package/build";
import { busyVendorIds, latestSnapshot, loadOffers } from "@/package/store";
import { matchSetups, sortChanges, type QuoteModel, type Setup } from "@/quotes/mia";
import { checkAnswers, closenessFor, FIDELITY_FOR_PRO, needsFounderOk, prosToAsk, SIZES, type CheckedItem, type QuoteItemInput } from "@/quotes/rules";
import { SITE_URL } from "@/site";
import { transition } from "@/state/transition";
import { addDaytimeMinutes, friendlyDate, friendlyLocal, localDate, type Clock } from "@/time";
import { loadProfile } from "@/vendor/load";
import type { MediaStore } from "@/vendor/media";
import { bookingRef, opsAlertEmails } from "./package-review";
import { applyQuotePick } from "./quote-pick";
import { asksReady } from "./quote-approval";

export interface QuoteDeps {
  db: Database;
  clock: Clock;
  config: Config;
  send: Senders;
  /** Sample pros allowed (never on the live site). */
  includeSample?: boolean;
  /** Mia for quote.match and quote.changes. Without her, code's rule matches setups and changes count as large. */
  model?: QuoteModel;
  /** Where the family's pictures are kept, so Mia can look at them when matching. */
  media?: MediaStore;
}

export const QUOTE_REMINDER_JOB = "quote_reminder";
export const QUOTE_EXPIRE_JOB = "quote_expire";
export const QUOTE_RELEASE_JOB = "quote_release";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
/** The price the pro is asked about first: the full decor set, or the cake. */
const headline = (sizes: OfferSize[] | null | undefined) => sizes?.find((x) => x.key === "full_cents") ?? sizes?.find((x) => x.key === "cake_cents") ?? sizes?.[0] ?? null;

const AREA_WORD: Record<PhotoArea, string> = { decor: "decor", cake: "cake" };
const wanted = (b: Brief, area: PhotoArea) => ["must_have", "nice_to_have"].includes(b.priorities?.[area]?.wish ?? "");
const photosOf = (b: Brief, area: PhotoArea) => b[`inspiration_${area}`]?.photos ?? [];

/** The areas that get a quote round: through MastiPop, with at least one of the family's pictures. */
export function quoteAreas(b: Brief): PhotoArea[] {
  return PHOTO_AREAS.filter((a) => wanted(b, a) && photosOf(b, a).length > 0 && !(a === "cake" && b.cake?.style === "own"));
}

/** Start the round when the family confirms (booking enters PACKAGE_REVIEW). Safe to call twice. */
export async function startQuoteRound(deps: QuoteDeps, bookingId: string): Promise<Partial<Record<PhotoArea, number>>> {
  if (!deps.config.quotes.enabled) return {};
  const [b] = await deps.db.select({ brief: bookings.brief }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return {};
  const asked: Partial<Record<PhotoArea, number>> = {};
  for (const area of quoteAreas(b.brief as Brief)) {
    // Top up to max_pros_per_category in all, so a second call asks nobody new.
    const have = await deps.db.select({ id: quoteRequests.id }).from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area)));
    asked[area] = await askMore(deps, bookingId, area, deps.config.quotes.max_pros_per_category - have.length);
  }
  // Founder approves the asks (decisions 2026-12-21): Mia's plan waits; the founder is emailed once.
  if (await asksWaitForFounder(deps, bookingId)) await asksReady(deps, bookingId);
  return asked;
}

/** True while Mia's planned asks for this booking wait for the founder (nothing sent to pros yet). */
export async function asksWaitForFounder(deps: Pick<QuoteDeps, "db" | "config">, bookingId: string): Promise<boolean> {
  if (!deps.config.quotes.founder_approves_asks) return false;
  const [b] = await deps.db.select({ sentAt: bookings.asksSentAt }).from(bookings).where(eq(bookings.id, bookingId));
  return !!b && !b.sentAt;
}

/** Ask up to `count` more eligible pros for one area (never one already asked). Returns how many. */
async function askMore(deps: QuoteDeps, bookingId: string, area: PhotoArea, count: number): Promise<number> {
  const { db, clock, config } = deps;
  const [b] = await db.select({ brief: bookings.brief, timeOfDay: bookings.timeOfDay }).from(bookings).where(eq(bookings.id, bookingId));
  const brief = b.brief as Brief;
  const offers = await loadOffers(db, { includeSample: !!deps.includeSample });
  const ctx = { today: localDate(clock.now(), config), config, busyVendorIds: await busyVendorIds(db, { date: brief.date, timeOfDay: b.timeOfDay, bookingId }) };
  const all = candidatesFor(area, offers, brief, ctx)
    .filter((c) => c.eligible)
    .map((c) => c.option);
  const before = await db.select({ vendorId: quoteRequests.vendorId }).from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area)));
  // §1.4 rule 5 order; Mia matches a few more than needed, since some have no close setup.
  const ranked = prosToAsk(all, Math.max(count * 2, config.quotes.max_pros_per_category), new Set(before.map((r) => r.vendorId)));
  const sized = count > 0 ? await offerSizesFor(deps, bookingId, area, brief, ranked, all) : new Map<string, OfferSize[]>();
  // Principal model (flow 10 step 6h): a pro whose price for the size the family agreed to is above
  // that price isn't asked. No agreed price (no estimate yet): everyone with a matched setup.
  const agreed = (brief[`estimate_${area}`] as { agreed_cents?: number } | undefined)?.agreed_cents;
  const picked = ranked
    .filter((p) => {
      const top = headline(sized.get(p.vendorId));
      return !!top && (agreed == null || top.cents + p.travelFeeCents <= agreed);
    })
    .slice(0, Math.max(0, count));
  const now = clock.now();
  const replyBy = addDaytimeMinutes(now, config.quotes.reply_daytime_minutes, config);
  // Founder approves the asks (decisions 2026-12-21): until then they're saved as DRAFT and nothing goes out.
  const draft = await asksWaitForFounder(deps, bookingId);
  for (const p of picked) {
    const [row] = await db
      .insert(quoteRequests)
      .values({ bookingId, area, vendorId: p.vendorId, sentAt: now, replyBy, offerSizes: sized.get(p.vendorId), state: draft ? "DRAFT" : "SENT" })
      .onConflictDoNothing()
      .returning({ id: quoteRequests.id });
    if (!row || draft) continue;
    await alertAndTime(deps, row.id, now);
  }
  // First round: fewer than min_pros_per_category could be asked, so the founder finds more by hand.
  // While the asks wait for the founder, the approval email says so instead.
  if (!draft && count > 0 && !before.length && picked.length < Math.min(config.quotes.min_pros_per_category, config.quotes.max_pros_per_category)) {
    const ref = bookingRef(config, bookingId);
    const word = AREA_WORD[area];
    const n = picked.length;
    const body = n
      ? `Only ${n} ${word} ${n === 1 ? "pro" : "pros"} could be asked for #${ref} (we aim for ${config.quotes.min_pros_per_category}). Please ask more by hand if you can: ${SITE_URL}/ops/review/${bookingId}`
      : `The family for #${ref} added ${word} pictures, but no eligible pro could be asked to quote. Please find one by hand: ${SITE_URL}/ops/review/${bookingId}`;
    for (const to of opsAlertEmails()) {
      await deps.send.email({ to, template: "quote_no_pro", subject: n ? `Only ${n} ${word} ${n === 1 ? "pro" : "pros"} asked for #${ref}` : `No ${word} pro to quote for #${ref}`, body });
    }
  }
  return picked.length;
}

/** The ask goes to the pro, with the follow-up and the closing timers. */
async function alertAndTime(deps: QuoteDeps, requestId: string, now: Date) {
  const { db, config } = deps;
  await tellPro(deps, requestId, "new");
  await scheduleJob(db, { kind: QUOTE_REMINDER_JOB, entity: "quote_request", entityId: requestId, runAt: addDaytimeMinutes(now, config.quotes.reminder_daytime_minutes, config) });
  // Asked to reply within reply_daytime_minutes; the request closes at expire_daytime_minutes.
  await scheduleJob(db, { kind: QUOTE_EXPIRE_JOB, entity: "quote_request", entityId: requestId, runAt: addDaytimeMinutes(now, config.quotes.expire_daytime_minutes, config) });
}

/** A planned ask goes out now (founder's Send, or Mia after the wait): DRAFT → SENT, reply time from now. */
export async function sendDraftAsk(deps: QuoteDeps, requestId: string, actor: "founder" | "system", reason: string): Promise<boolean> {
  const [r] = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.id, requestId));
  if (!r || r.state !== "DRAFT") return false;
  const now = deps.clock.now();
  await transition(deps.db, {
    entity: "quote_request",
    id: r.id,
    to: "SENT",
    actor,
    expectedVersion: r.version,
    reason,
    set: { sentAt: now, replyBy: addDaytimeMinutes(now, deps.config.quotes.reply_daytime_minutes, deps.config) },
  });
  await alertAndTime(deps, r.id, now);
  return true;
}

/**
 * Per pro, the price of each size from their own list (fixed-price ask): Mia names the closest setup to
 * the family's pictures, code reads that setup's price for this party (without the travel fee, which is
 * added on the line as before).
 */
async function offerSizesFor(deps: QuoteDeps, bookingId: string, area: PhotoArea, brief: Brief, pros: PricedOption[], all: PricedOption[]): Promise<Map<string, OfferSize[]>> {
  const setupsOf = new Map<string, (Setup & { label: string })[]>();
  for (const p of pros) {
    setupsOf.set(
      p.vendorId,
      all.filter((o) => o.vendorId === p.vendorId).map((o) => ({ id: o.pkgId, name: o.name, includes: o.includes, cents: o.quoteCents - o.travelFeeCents, label: o.name })),
    );
  }
  const ins = brief[`inspiration_${area}`];
  const rows = await deps.db
    .select({ id: inspirationPhotos.id, path: inspirationPhotos.storagePath, type: inspirationPhotos.contentType })
    .from(inspirationPhotos)
    .where(and(eq(inspirationPhotos.bookingId, bookingId), eq(inspirationPhotos.area, area), isNull(inspirationPhotos.removedAt)));
  const photos: { bytes: Uint8Array; contentType: string; note: string | null }[] = [];
  for (const r of rows) {
    const note = ins?.photos?.find((x) => x.id === r.id)?.note ?? null;
    const bytes = deps.media ? await deps.media.get(r.path).catch(() => null) : null;
    photos.push({ bytes: bytes ?? new Uint8Array(), contentType: bytes ? r.type : "none", note });
  }
  const matches = await matchSetups(deps.model, {
    area,
    photos,
    fidelity: ins?.fidelity ? FIDELITY_FOR_PRO[ins.fidelity] : null,
    pros: [...setupsOf].map(([vendorId, setups]) => ({ vendorId, setups })),
  });
  const out = new Map<string, OfferSize[]>();
  for (const [vendorId, m] of matches) {
    const setups = setupsOf.get(vendorId) ?? [];
    const sizes: OfferSize[] = [];
    for (const s of SIZES[area]) {
      const hit = setups.find((x) => x.id === m.sizes[s.key]);
      if (hit && hit.cents > 0 && hit.cents <= deps.config.quotes.max_price_cents) sizes.push({ key: s.key, cents: hit.cents, pkgId: hit.id, setup: hit.label, by: m.by });
    }
    if (sizes.length) out.set(vendorId, sizes);
  }
  return out;
}

/** The ask (or the reminder) to the pro, with a one-time link that signs them in and opens the request. */
async function tellPro(deps: QuoteDeps, requestId: string, kind: "new" | "reminder") {
  const { db, config } = deps;
  const [q] = await db.select({ r: quoteRequests, brief: bookings.brief, timeOfDay: bookings.timeOfDay, testRun: bookings.testRun }).from(quoteRequests).innerJoin(bookings, eq(bookings.id, quoteRequests.bookingId)).where(eq(quoteRequests.id, requestId));
  const p = await loadProfile(db, q.r.vendorId);
  const brief = q.brief as Brief;
  const token = await createVendorLink(deps, q.r.vendorId, { purpose: "quote", redirectTo: `/pro/quote/${requestId}`, expiresAt: new Date(q.r.replyBy.getTime() + 2 * 86_400_000) });
  const hi = greeting(p.contactName, q.testRun);
  const job = jobWords(q.r.area, q.r.offerSizes, brief, q.timeOfDay);
  // The follow-up gives the time the request closes, not the reply time that has just passed.
  const by = friendlyLocal(kind === "new" ? q.r.replyBy : addDaytimeMinutes(q.r.sentAt, config.quotes.expire_daytime_minutes, config), config);
  const body =
    kind === "new"
      ? `${hi} New ${job}. Are you available? The family's picture and details are here. Please reply by ${by}: ${SITE_URL}/pro/r/${token}`
      : `${hi} A quick reminder about the ${job}. Are you available? Please reply by ${by}: ${SITE_URL}/pro/r/${token}`;
  const subject = (q.testRun ? "Test run: " : "") + (kind === "new" ? `New ${job}` : `Reminder: ${AREA_WORD[q.r.area]} job, reply by ${by}`);
  const email = p.email ?? p.contactEmail;
  // The founder's note goes in the email and the app; the WhatsApp or text alert keeps its set wording.
  const note = q.r.founderNote ? `\n\nA note from MastiPop: ${q.r.founderNote}` : "";
  if (email) await deps.send.email({ to: email, template: kind === "new" ? "quote_request" : "quote_reminder", subject, body: body + note });
  if (p.phone) await alertPro(deps, p, kind === "new" ? "quote_request" : "quote_reminder", body);
}

/** Test runs (decisions 2026-12-22): every message to a pro about one says so, right after hello. */
export const TEST_RUN_LINE = "This is a test run as we get ready to launch in January.";
export function greeting(contactName: string | null | undefined, testRun = false) {
  const hi = contactName ? `Hi ${contactName.split(/\s+/)[0]}, it's Mia from MastiPop.` : "Hi, it's Mia from MastiPop.";
  return testRun ? `${hi} ${TEST_RUN_LINE}` : hi;
}

/** "decor job for $550 on Sat, Jan 9, afternoon in Fremont": the heart of the ask, also shown to the founder. */
export function jobWords(area: PhotoArea, sizes: OfferSize[] | null | undefined, brief: Brief, timeOfDay: string | null) {
  const top = headline(sizes);
  return `${AREA_WORD[area]} job${top ? ` for ${money(top.cents)}` : ""}${whenWords(brief, timeOfDay)}${cityForZip(brief.zip) ? ` in ${cityForZip(brief.zip)}` : ""}`;
}

/** Eligible pros for this area not asked yet (any state), in §1.4 rule 5 order: who the founder may add. */
export async function askablePros(deps: QuoteDeps, bookingId: string, area: PhotoArea): Promise<PricedOption[]> {
  const { db, clock, config } = deps;
  const [b] = await db.select({ brief: bookings.brief, timeOfDay: bookings.timeOfDay }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return [];
  const brief = b.brief as Brief;
  const offers = await loadOffers(db, { includeSample: !!deps.includeSample });
  const ctx = { today: localDate(clock.now(), config), config, busyVendorIds: await busyVendorIds(db, { date: brief.date, timeOfDay: b.timeOfDay, bookingId }) };
  const all = candidatesFor(area, offers, brief, ctx)
    .filter((c) => c.eligible)
    .map((c) => c.option);
  const before = await db.select({ vendorId: quoteRequests.vendorId }).from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area)));
  return prosToAsk(all, config.quotes.max_pros_per_category * 5, new Set(before.map((r) => r.vendorId)));
}

/** The founder adds a pro to the planned asks: sizes matched by Mia (or code's rule), saved as DRAFT. */
export async function addDraftAsk(deps: QuoteDeps, bookingId: string, area: PhotoArea, vendorId: string): Promise<QuoteResult & { requestId?: string }> {
  const { db, clock, config } = deps;
  const [b] = await db.select({ brief: bookings.brief, timeOfDay: bookings.timeOfDay }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return { ok: false, reason: "No such booking." };
  const brief = b.brief as Brief;
  const askable = await askablePros(deps, bookingId, area);
  const pro = askable.find((p) => p.vendorId === vendorId);
  if (!pro) return { ok: false, reason: "That pro can't be asked for this party (not eligible, busy, or already asked)." };
  const offers = await loadOffers(db, { includeSample: !!deps.includeSample });
  const ctx = { today: localDate(clock.now(), config), config, busyVendorIds: await busyVendorIds(db, { date: brief.date, timeOfDay: b.timeOfDay, bookingId }) };
  const all = candidatesFor(area, offers, brief, ctx)
    .filter((c) => c.eligible)
    .map((c) => c.option);
  const sizes = (await offerSizesFor(deps, bookingId, area, brief, [pro], all)).get(vendorId);
  if (!sizes?.length) return { ok: false, reason: "No setup on that pro's list fits this design, so there's no price to ask with." };
  const now = clock.now();
  const [row] = await db
    .insert(quoteRequests)
    .values({ bookingId, area, vendorId, sentAt: now, replyBy: addDaytimeMinutes(now, config.quotes.reply_daytime_minutes, config), offerSizes: sizes, state: "DRAFT" })
    .onConflictDoNothing()
    .returning({ id: quoteRequests.id });
  return row ? { ok: true, requestId: row.id } : { ok: false, reason: "That pro is already on the list." };
}

/** Job alerts go the way the pro chose at sign-up (flow 05 step 8): WhatsApp, or else a text message. */
export async function alertPro(deps: QuoteDeps, p: { phone: string | null; contactChannel: "sms" | "whatsapp" | null }, template: string, body: string) {
  if (!p.phone) return;
  if (p.contactChannel === "whatsapp") await deps.send.whatsapp({ to: p.phone, template, body });
  else await deps.send.sms({ to: p.phone, template, body });
}

/** " on Sat, Jan 9, afternoon", from the party date and time of day. */
export function whenWords(brief: Brief, timeOfDay: string | null) {
  return `${brief.date ? ` on ${friendlyDate(brief.date)}` : ""}${timeOfDay ? `, ${timeOfDay}` : ""}`;
}

export function quoteReminderHandler(deps: QuoteDeps): JobHandler {
  return async (job) => {
    if (!job.entityId) return;
    const [r] = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.id, job.entityId));
    if (!r || r.state !== "SENT" || r.remindedAt) return;
    await tellPro(deps, r.id, "reminder");
    await deps.db.update(quoteRequests).set({ remindedAt: deps.clock.now() }).where(eq(quoteRequests.id, r.id));
  };
}

/** No answer in time: EXPIRED, and the next eligible pro is asked if the parent's promise still allows. */
export function quoteExpireHandler(deps: QuoteDeps): JobHandler {
  return async (job) => {
    if (!job.entityId) return;
    const [r] = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.id, job.entityId));
    if (!r || (r.state !== "SENT" && r.state !== "ANSWERED")) return;
    await transition(deps.db, { entity: "quote_request", id: r.id, to: "EXPIRED", actor: "system", expectedVersion: r.version, reason: r.state === "SENT" ? "no answer by the reply time" : "not confirmed by the reply time" });
    await askNextIfTime(deps, r.bookingId, r.area);
  };
}

/** States where the family has held their date or gone further: a pro on the package is then booked through flow 06. */
const HELD_OR_LATER = ["HELD", "APPROVED", "SOURCING", "CONFIRMED", "NEEDS_ATTENTION", "BOOKED", "DETAILS_LOCKED", "PARTY_DAY", "COMPLETED", "CLOSED"];

/**
 * quotes.pro_hold_hours after the pro confirmed: unless the family has held their date with this pro's
 * answer on the package, the pro is told they're free that day (RELEASED). A later hold reaches them as
 * a normal job offer.
 */
export function quoteReleaseHandler(deps: QuoteDeps): JobHandler {
  return async (job) => {
    if (!job.entityId) return;
    const [r] = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.id, job.entityId));
    if (!r || r.state !== "CONFIRMED") return;
    const [b] = await deps.db.select({ state: bookings.state, brief: bookings.brief, timeOfDay: bookings.timeOfDay, testRun: bookings.testRun }).from(bookings).where(eq(bookings.id, r.bookingId));
    const snap = await latestSnapshot(deps.db, r.bookingId);
    const onPackage = !!snap?.lines.some((l) => l.quote?.requestId === r.id);
    if (b && HELD_OR_LATER.includes(b.state) && onPackage) return;
    await transition(deps.db, { entity: "quote_request", id: r.id, to: "RELEASED", actor: "system", expectedVersion: r.version, reason: "not held within the hold time", set: { releasedAt: deps.clock.now() } });
    const p = await loadProfile(deps.db, r.vendorId);
    const hi = greeting(p.contactName, b?.testRun);
    const body = `${hi} The ${AREA_WORD[r.area]} job${b ? whenWords(b.brief as Brief, b.timeOfDay) : ""} didn't go ahead, so you're free that day. Thank you for saying yes. We'll ask you about the next one.`;
    const email = p.email ?? p.contactEmail;
    if (email) await deps.send.email({ to: email, template: "quote_released", subject: `${b?.testRun ? "Test run: " : ""}The ${AREA_WORD[r.area]} job didn't go ahead`, body });
    await alertPro(deps, p, "quote_released", body);
  };
}

async function askNextIfTime(deps: QuoteDeps, bookingId: string, area: PhotoArea) {
  const [b] = await deps.db.select({ state: bookings.state, reviewDueAt: bookings.reviewDueAt }).from(bookings).where(eq(bookings.id, bookingId));
  if (b?.state !== "PACKAGE_REVIEW" || !b.reviewDueAt) return;
  if (addDaytimeMinutes(deps.clock.now(), deps.config.quotes.expire_daytime_minutes, deps.config) > b.reviewDueAt) return;
  // Nobody new is asked while enough answers could still come in (min_answers).
  const rows = await deps.db.select({ state: quoteRequests.state }).from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area)));
  const live = rows.filter((r) => ["SENT", "ANSWERED", "CONFIRMED"].includes(r.state)).length;
  if (live >= deps.config.quotes.min_answers || rows.length >= deps.config.quotes.max_pros_per_category) return;
  await askMore(deps, bookingId, area, deps.config.quotes.min_answers - live);
}

// ---------- the pro's side ----------

export interface ProQuoteView {
  id: string;
  version: number;
  area: PhotoArea;
  state: string;
  replyByText: string;
  party: { occasion: string; date: string | null; timeOfDay: string | null; city: string | null; kids: number | null; ages: string[]; theme: string | null };
  cakeWords: string | null;
  fidelity: string | null;
  photos: { id: string; note: string | null }[];
  /** The job's price per size, from the pro's own list: the headline first. */
  offer: { key: OfferSize["key"]; label: string; cents: number; setup: string }[];
  holdHours: number;
  answered: CheckedItem[];
  /** The founder's note on this ask, if any. */
  note: string | null;
  /** Part of a test run before launch (decisions 2026-12-22). */
  testRun: boolean;
}

/** One request, only for the pro it was sent to. Never the family's budget, quotes, name or contact. */
export async function proQuote(deps: Pick<QuoteDeps, "db" | "config">, vendorId: string, requestId: string): Promise<ProQuoteView | null> {
  const [q] = await deps.db
    .select({ r: quoteRequests, brief: bookings.brief, timeOfDay: bookings.timeOfDay, testRun: bookings.testRun })
    .from(quoteRequests)
    .innerJoin(bookings, eq(bookings.id, quoteRequests.bookingId))
    .where(and(eq(quoteRequests.id, requestId), eq(quoteRequests.vendorId, vendorId)));
  // A planned ask the founder hasn't sent yet isn't the pro's to see.
  if (!q || q.r.state === "DRAFT") return null;
  const b = q.brief as Brief;
  const ins = b[`inspiration_${q.r.area}`];
  const items = await deps.db.select().from(quoteItems).where(eq(quoteItems.quoteRequestId, requestId)).orderBy(asc(quoteItems.createdAt));
  const cake = q.r.area === "cake" && b.cake ? [b.cake.style === "cupcakes" ? "cupcakes" : `${b.cake.style} cake`, b.cake.flavours?.join(" or "), b.cake.diet?.join(", ").replace(/_/g, "-")].filter(Boolean).join(", ") : null;
  const sizes = q.r.offerSizes ?? [];
  const top = headline(sizes);
  return {
    id: q.r.id,
    version: q.r.version,
    area: q.r.area,
    state: q.r.state,
    replyByText: friendlyLocal(q.r.replyBy, deps.config),
    party: {
      occasion: b.occasion === "baby_shower" ? "Baby shower" : b.occasion === "birthday" ? `Birthday${b.child?.age_turning ? `, turning ${b.child.age_turning}` : ""}` : "Celebration",
      date: b.date ? friendlyDate(b.date) : null,
      timeOfDay: q.timeOfDay ?? b.time_of_day ?? null,
      city: cityForZip(b.zip),
      kids: b.kids ?? null,
      ages: b.kids_ages ?? [],
      theme: b.theme ?? null,
    },
    cakeWords: cake,
    fidelity: ins?.fidelity ? FIDELITY_FOR_PRO[ins.fidelity] : null,
    photos: (ins?.photos ?? []).map((p) => ({ id: p.id, note: p.note ?? null })),
    offer: [...sizes]
      .sort((x, y) => (x === top ? -1 : y === top ? 1 : 0))
      .map((x) => ({ key: x.key, label: SIZES[q.r.area].find((s) => s.key === x.key)?.label ?? "", cents: x.cents, setup: x.setup })),
    holdHours: deps.config.quotes.pro_hold_hours,
    answered: items.map(itemView),
    note: q.r.founderNote,
    testRun: q.testRun,
  };
}

const itemView = (i: typeof quoteItems.$inferSelect): CheckedItem => ({
  photoId: i.inspirationPhotoId,
  answer: i.answer,
  changes: i.changes,
  closeness: i.closeness,
  backdropCents: i.backdropCents,
  fullCents: i.fullCents,
  cakeCents: i.cakeCents,
  changeSize: i.changeSize,
  familyWords: i.familyWords,
});

/** The pro's highest public price in that area's category, or null when none is on file. */
async function maxPublicCents(deps: QuoteDeps, vendorId: string, area: PhotoArea): Promise<number | null> {
  const offers = await loadOffers(deps.db, { includeSample: true });
  const prices = offers.filter((o) => o.vendorId === vendorId && o.service === AREA_TO_SERVICE[area] && o.pkg.publicPriceCents).map((o) => o.pkg.publicPriceCents!);
  return prices.length ? Math.max(...prices) : null;
}

export type QuoteResult = { ok: true } | { ok: false; reason: string };

/** An answer that can go to the family: as it is, or small changes Mia could put in plain words. */
const usable = (i: CheckedItem) => i.answer === "as_is" || (i.answer === "with_changes" && i.changeSize === "small" && !!i.familyWords);

/**
 * The pro's answers, by tap (fixed-price ask): per picture, can they recreate it and what would change.
 * Mia sorts any changes small or large; prices come from the job's offer, never from the pro. Only
 * large changes or "No": the request is closed (DECLINED). Otherwise it waits for "Yes, it all works".
 */
export async function submitQuote(deps: QuoteDeps, vendorId: string, input: { requestId: string; version: number; items: QuoteItemInput[] }): Promise<QuoteResult> {
  const view = await proQuote(deps, vendorId, input.requestId);
  if (!view) return { ok: false, reason: "That request isn't yours." };
  if (view.state !== "SENT") return { ok: false, reason: "This request is already closed. Thank you." };
  const live = await deps.db.select({ id: inspirationPhotos.id }).from(inspirationPhotos).where(inArray(inspirationPhotos.id, view.photos.length ? view.photos.map((p) => p.id) : ["00000000-0000-0000-0000-000000000000"]));
  const photoIds = view.photos.map((p) => p.id).filter((id) => live.some((l) => l.id === id));
  const checked = checkAnswers({ items: input.items }, { photoIds });
  if (!checked.ok) return checked;
  const price = (k: OfferSize["key"]) => view.offer.find((o) => o.key === k)?.cents ?? null;
  const items: CheckedItem[] = [];
  for (const i of checked.items) {
    if (i.answer === "not_this") {
      items.push({ photoId: i.photoId, answer: "not_this", changes: null, closeness: null, backdropCents: null, fullCents: null, cakeCents: null, changeSize: null, familyWords: null });
      continue;
    }
    let sorted: { size: "small" | "large"; familyWords: string | null } | null = null;
    if (i.answer === "with_changes") {
      const r = await sortChanges(deps.model, { area: view.area, fidelity: view.fidelity, familyNote: view.photos.find((p) => p.id === i.photoId)?.note ?? null, changes: i.changes ?? "" });
      // Mia couldn't be reached: nothing is saved, so the pro can send again.
      if (r.by === "none" && deps.model) return { ok: false, reason: "That didn't go through. Please try again in a minute." };
      sorted = r;
    }
    items.push({
      photoId: i.photoId,
      answer: i.answer,
      changes: i.changes,
      closeness: closenessFor(i.answer, sorted?.size),
      backdropCents: price("backdrop_cents"),
      fullCents: price("full_cents"),
      cakeCents: price("cake_cents"),
      changeSize: sorted?.size ?? null,
      familyWords: sorted?.familyWords ?? null,
    });
  }
  if (!view.offer.length) return { ok: false, reason: "This request has no price yet. Mia will be in touch." };
  const needsOk = needsFounderOk(view.offer.map((o) => o.cents), await maxPublicCents(deps, vendorId, view.area));
  const anyUsable = items.some(usable);
  try {
    await deps.db.transaction(async (tx) => {
      const t = tx as unknown as Database;
      await transition(t, {
        entity: "quote_request",
        id: input.requestId,
        to: "ANSWERED",
        actor: "vendor",
        expectedVersion: input.version,
        reason: "pro answered",
        set: { answeredAt: deps.clock.now(), freeThatDay: true, needsFounderOk: needsOk },
      });
      await tx.insert(quoteItems).values(
        items.map((i) => ({ quoteRequestId: input.requestId, inspirationPhotoId: i.photoId, answer: i.answer, changes: i.changes, closeness: i.closeness, backdropCents: i.backdropCents, fullCents: i.fullCents, cakeCents: i.cakeCents, changeSize: i.changeSize ?? null, familyWords: i.familyWords ?? null })),
      );
      if (!anyUsable) {
        const why = items.some((i) => i.answer === "with_changes") ? "changes too large for this family" : "can't recreate it";
        await transition(t, { entity: "quote_request", id: input.requestId, to: "DECLINED", actor: "system", expectedVersion: input.version + 1, reason: why });
      }
    });
  } catch {
    return { ok: false, reason: "This request changed while you were answering. Please reload and try again." };
  }
  if (!anyUsable) {
    const [rq] = await deps.db.select({ bookingId: quoteRequests.bookingId }).from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
    await askNextIfTime(deps, rq.bookingId, view.area);
  }
  return { ok: true };
}

/**
 * "Do the design, date, time and price work for you?" by tap. Yes: CONFIRMED, the answer can go in the
 * package, and the pro is released after quotes.pro_hold_hours unless the family holds with them.
 * No: DECLINED, and the next pro is asked if there's time.
 */
export async function confirmQuote(deps: QuoteDeps, vendorId: string, input: { requestId: string; version: number; works: boolean }): Promise<QuoteResult> {
  const view = await proQuote(deps, vendorId, input.requestId);
  if (!view) return { ok: false, reason: "That request isn't yours." };
  if (view.state !== "ANSWERED" || !view.answered.some(usable)) return { ok: false, reason: "This request is already closed. Thank you." };
  const [r] = await deps.db.select({ bookingId: quoteRequests.bookingId, needsFounderOk: quoteRequests.needsFounderOk }).from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
  const now = deps.clock.now();
  try {
    await transition(deps.db, {
      entity: "quote_request",
      id: input.requestId,
      to: input.works ? "CONFIRMED" : "DECLINED",
      actor: "vendor",
      expectedVersion: input.version,
      reason: input.works ? "design, date, time and price work" : "design, date, time or price doesn't work",
      set: input.works ? { confirmedAt: now } : {},
    });
  } catch {
    return { ok: false, reason: "This request changed while you were answering. Please reload and try again." };
  }
  if (!input.works) {
    await askNextIfTime(deps, r.bookingId, view.area);
    return { ok: true };
  }
  await scheduleJob(deps.db, { kind: QUOTE_RELEASE_JOB, entity: "quote_request", entityId: input.requestId, runAt: new Date(now.getTime() + deps.config.quotes.pro_hold_hours * 3_600_000) });
  // Flow 10 part 3: while the founder reviews, the package takes code's pick among the confirmed answers.
  await applyQuotePick(deps, r.bookingId, view.area);
  if (r.needsFounderOk) {
    const ref = bookingRef(deps.config, r.bookingId);
    for (const to of opsAlertEmails()) {
      await deps.send.email({ to, template: "quote_price_check", subject: `Quote above public price for #${ref}`, body: `A ${AREA_WORD[view.area]} price for #${ref} is above that pro's public prices. It stays hidden from the family until you OK it: ${SITE_URL}/ops/review/${r.bookingId}` });
    }
  }
  return { ok: true };
}

/** Not free that day, or not for them: closed by tap, and the next eligible pro is asked if there's time. */
export async function declineQuote(deps: QuoteDeps, vendorId: string, input: { requestId: string; version: number; reason: "busy" | "not_for_me" }): Promise<QuoteResult> {
  const view = await proQuote(deps, vendorId, input.requestId);
  if (!view) return { ok: false, reason: "That request isn't yours." };
  if (view.state !== "SENT") return { ok: false, reason: "This request is already closed. Thank you." };
  const [r] = await deps.db.select({ bookingId: quoteRequests.bookingId }).from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
  try {
    await transition(deps.db, {
      entity: "quote_request",
      id: input.requestId,
      to: "DECLINED",
      actor: "vendor",
      expectedVersion: input.version,
      reason: input.reason === "busy" ? "not free that day" : "not for them",
      set: { freeThatDay: input.reason === "busy" ? false : null },
    });
  } catch {
    return { ok: false, reason: "This request changed while you were answering. Please reload and try again." };
  }
  await askNextIfTime(deps, r.bookingId, view.area);
  return { ok: true };
}

/** Pro sign-in check for a family picture: only the pro asked, for a picture in that request's area. */
export async function proCanSeePhoto(db: Database, vendorId: string, requestId: string, photoId: string) {
  const [row] = await db
    .select({ path: inspirationPhotos.storagePath, type: inspirationPhotos.contentType })
    .from(quoteRequests)
    .innerJoin(inspirationPhotos, and(eq(inspirationPhotos.bookingId, quoteRequests.bookingId), eq(inspirationPhotos.area, quoteRequests.area)))
    .where(and(eq(quoteRequests.id, requestId), eq(quoteRequests.vendorId, vendorId), eq(inspirationPhotos.id, photoId), ne(quoteRequests.state, "DRAFT")));
  return row ?? null;
}

// ---------- the founder's side ----------

export interface OpsQuote {
  id: string;
  area: PhotoArea;
  vendorId: string;
  vendorName: string;
  level: string | null;
  state: string;
  sentText: string;
  replyByText: string;
  answeredText: string | null;
  needsFounderOk: boolean;
  founderOkText: string | null;
  /** The job's price per size and the setup on the pro's list it came from. */
  offer: OfferSize[];
  confirmedText: string | null;
  releasedText: string | null;
  items: CheckedItem[];
}

export async function quotesForBooking(db: Database, cfg: Config, bookingId: string): Promise<OpsQuote[]> {
  const rows = await db
    .select({ r: quoteRequests, business: vendors.businessName, display: vendors.displayName })
    .from(quoteRequests)
    .innerJoin(vendors, eq(vendors.id, quoteRequests.vendorId))
    .where(eq(quoteRequests.bookingId, bookingId))
    .orderBy(asc(quoteRequests.area), asc(quoteRequests.sentAt));
  if (!rows.length) return [];
  const items = await db.select().from(quoteItems).where(inArray(quoteItems.quoteRequestId, rows.map((x) => x.r.id))).orderBy(asc(quoteItems.createdAt));
  const levels = await db.select({ vendorId: vendorServices.vendorId, category: vendorServices.category, level: vendorServices.level }).from(vendorServices).where(inArray(vendorServices.vendorId, rows.map((x) => x.r.vendorId)));
  return rows.map(({ r, business, display }) => ({
    id: r.id,
    area: r.area,
    vendorId: r.vendorId,
    vendorName: business ?? display ?? "A pro",
    level: levels.find((l) => l.vendorId === r.vendorId && l.category === AREA_TO_SERVICE[r.area])?.level ?? null,
    state: r.state,
    sentText: friendlyLocal(r.sentAt, cfg),
    replyByText: friendlyLocal(r.replyBy, cfg),
    answeredText: r.answeredAt ? friendlyLocal(r.answeredAt, cfg) : null,
    needsFounderOk: r.needsFounderOk,
    founderOkText: r.founderOkAt ? `${friendlyLocal(r.founderOkAt, cfg)} by ${r.founderOkBy}` : null,
    offer: r.offerSizes ?? [],
    confirmedText: r.confirmedAt ? friendlyLocal(r.confirmedAt, cfg) : null,
    releasedText: r.releasedAt ? friendlyLocal(r.releasedAt, cfg) : null,
    items: items.filter((i) => i.quoteRequestId === r.id).map(itemView),
  }));
}

/** The founder OKs a price above the pro's public prices (hard rule 11), logged with who and when. */
export async function okQuotePrice(deps: Pick<QuoteDeps, "db" | "clock">, input: { requestId: string; actor: string }): Promise<QuoteResult> {
  const [r] = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
  if (!r || !["ANSWERED", "CONFIRMED"].includes(r.state) || !r.needsFounderOk) return { ok: false, reason: "Nothing to OK on that quote." };
  if (r.founderOkAt) return { ok: true };
  await deps.db.update(quoteRequests).set({ founderOkAt: deps.clock.now(), founderOkBy: input.actor }).where(eq(quoteRequests.id, r.id));
  return { ok: true };
}
