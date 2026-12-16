// Flow 10 part 2 (quotes first, principal model): after the family confirms, every eligible pro whose
// typical price is within the family's agreed price (up to quotes.max_pros_per_category) is asked to
// quote on the family's pictures. Pros answer by tap on /pro/quote/<id>; reminders and
// expiry are scheduled_jobs timers; the founder sees every quote in the booking review.
// Scoped views (hard rule 5): pros never see the family's budget, existing quotes, name or contact.
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Senders } from "@/adapters";
import { createVendorLink } from "@/auth/vendor";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, inspirationPhotos, quoteItems, quoteRequests, vendors, vendorServices } from "@/db/schema";
import { cityForZip } from "@/geo/zip-city";
import { PHOTO_AREAS, type Brief, type PhotoArea } from "@/intake/fields";
import { scheduleJob, type JobHandler } from "@/jobs";
import { AREA_TO_SERVICE } from "@/package/areas";
import { candidatesFor } from "@/package/build";
import { busyVendorIds, loadOffers } from "@/package/store";
import { typicalPrices, withinAgreed } from "@/quotes/estimate";
import { checkQuote, FIDELITY_FOR_PRO, prosToAsk, SIZES, type CheckedItem, type QuoteItemInput } from "@/quotes/rules";
import { SITE_URL } from "@/site";
import { transition } from "@/state/transition";
import { addDaytimeMinutes, friendlyDate, friendlyLocal, localDate, type Clock } from "@/time";
import { loadProfile } from "@/vendor/load";
import { bookingRef, opsAlertEmails } from "./package-review";
import { applyQuotePick } from "./quote-pick";

export interface QuoteDeps {
  db: Database;
  clock: Clock;
  config: Config;
  send: Senders;
  /** Sample pros allowed (never on the live site). */
  includeSample?: boolean;
}

export const QUOTE_REMINDER_JOB = "quote_reminder";
export const QUOTE_EXPIRE_JOB = "quote_expire";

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
  return asked;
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
  // Principal model (flow 10 step 6h): pros whose typical price is above what the family agreed to
  // aren't asked. No agreed price (no estimate yet): everyone eligible.
  const agreed = (brief[`estimate_${area}`] as { agreed_cents?: number } | undefined)?.agreed_cents;
  const fits = withinAgreed(typicalPrices(all), agreed);
  const eligible = all.filter((o) => fits(o.vendorId));
  const before = await db.select({ vendorId: quoteRequests.vendorId }).from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area)));
  const picked = prosToAsk(eligible, count, new Set(before.map((r) => r.vendorId)));
  const now = clock.now();
  const replyBy = addDaytimeMinutes(now, config.quotes.reply_daytime_minutes, config);
  for (const p of picked) {
    const [row] = await db
      .insert(quoteRequests)
      .values({ bookingId, area, vendorId: p.vendorId, sentAt: now, replyBy })
      .onConflictDoNothing()
      .returning({ id: quoteRequests.id });
    if (!row) continue;
    await tellPro(deps, row.id, "new");
    await scheduleJob(db, { kind: QUOTE_REMINDER_JOB, entity: "quote_request", entityId: row.id, runAt: addDaytimeMinutes(now, config.quotes.reminder_daytime_minutes, config) });
    // Asked to reply within reply_daytime_minutes; the request closes at expire_daytime_minutes.
    await scheduleJob(db, { kind: QUOTE_EXPIRE_JOB, entity: "quote_request", entityId: row.id, runAt: addDaytimeMinutes(now, config.quotes.expire_daytime_minutes, config) });
  }
  if (count > 0 && !picked.length && !before.length) {
    const ref = bookingRef(config, bookingId);
    for (const to of opsAlertEmails()) {
      await deps.send.email({ to, template: "quote_no_pro", subject: `No ${AREA_WORD[area]} pro to quote for #${ref}`, body: `The family for #${ref} added ${AREA_WORD[area]} pictures, but no eligible pro could be asked to quote. Please find one by hand: ${SITE_URL}/ops/review/${bookingId}` });
    }
  }
  return picked.length;
}

/** The ask (or the reminder) to the pro, with a one-time link that signs them in and opens the request. */
async function tellPro(deps: QuoteDeps, requestId: string, kind: "new" | "reminder") {
  const { db, config } = deps;
  const [q] = await db.select({ r: quoteRequests, brief: bookings.brief, timeOfDay: bookings.timeOfDay }).from(quoteRequests).innerJoin(bookings, eq(bookings.id, quoteRequests.bookingId)).where(eq(quoteRequests.id, requestId));
  const p = await loadProfile(db, q.r.vendorId);
  const brief = q.brief as Brief;
  const token = await createVendorLink(deps, q.r.vendorId, { purpose: "quote", redirectTo: `/pro/quote/${requestId}`, expiresAt: new Date(q.r.replyBy.getTime() + 2 * 86_400_000) });
  const hi = p.contactName ? `Hi ${p.contactName.split(/\s+/)[0]}, it's Mia from MastiPop.` : "Hi, it's Mia from MastiPop.";
  const n = photosOf(brief, q.r.area).length;
  const party = `${brief.occasion === "baby_shower" ? "a baby shower" : "a birthday"}${brief.date ? ` on ${friendlyDate(brief.date)}` : ""}${q.timeOfDay ? ` (${q.timeOfDay})` : ""}${cityForZip(brief.zip) ? ` in ${cityForZip(brief.zip)}` : ""}`;
  // The follow-up gives the time the request closes, not the reply time that has just passed.
  const by = friendlyLocal(kind === "new" ? q.r.replyBy : addDaytimeMinutes(q.r.sentAt, config.quotes.expire_daytime_minutes, config), config);
  const body =
    kind === "new"
      ? `${hi} A family would love your quote for their ${AREA_WORD[q.r.area]}: ${party}. They've shared ${n === 1 ? "a picture" : `${n} pictures`}. Can you take a look and reply by ${by}? ${SITE_URL}/pro/r/${token}`
      : `${hi} A quick reminder: the family for ${party} is waiting for your ${AREA_WORD[q.r.area]} quote. Please reply by ${by}: ${SITE_URL}/pro/r/${token}`;
  const subject = kind === "new" ? `Quote request: ${AREA_WORD[q.r.area]} for ${party}` : `Reminder: ${AREA_WORD[q.r.area]} quote by ${by}`;
  const email = p.email ?? p.contactEmail;
  if (email) await deps.send.email({ to: email, template: kind === "new" ? "quote_request" : "quote_reminder", subject, body });
  if (p.phone) await deps.send.sms({ to: p.phone, template: kind === "new" ? "quote_request" : "quote_reminder", body });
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
    if (!r || r.state !== "SENT") return;
    await transition(deps.db, { entity: "quote_request", id: r.id, to: "EXPIRED", actor: "system", expectedVersion: r.version, reason: "no answer by the reply time" });
    await askNextIfTime(deps, r.bookingId, r.area);
  };
}

async function askNextIfTime(deps: QuoteDeps, bookingId: string, area: PhotoArea) {
  const [b] = await deps.db.select({ state: bookings.state, reviewDueAt: bookings.reviewDueAt }).from(bookings).where(eq(bookings.id, bookingId));
  if (b?.state !== "PACKAGE_REVIEW" || !b.reviewDueAt) return;
  if (addDaytimeMinutes(deps.clock.now(), deps.config.quotes.expire_daytime_minutes, deps.config) > b.reviewDueAt) return;
  // Nobody new is asked while enough answers could still come in (min_answers).
  const rows = await deps.db.select({ state: quoteRequests.state }).from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area)));
  const live = rows.filter((r) => r.state === "SENT" || r.state === "ANSWERED").length;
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
  sizes: { key: "backdrop_cents" | "full_cents" | "cake_cents"; label: string }[];
  answered: CheckedItem[];
}

/** One request, only for the pro it was sent to. Never the family's budget, quotes, name or contact. */
export async function proQuote(deps: Pick<QuoteDeps, "db" | "config">, vendorId: string, requestId: string): Promise<ProQuoteView | null> {
  const [q] = await deps.db
    .select({ r: quoteRequests, brief: bookings.brief, timeOfDay: bookings.timeOfDay })
    .from(quoteRequests)
    .innerJoin(bookings, eq(bookings.id, quoteRequests.bookingId))
    .where(and(eq(quoteRequests.id, requestId), eq(quoteRequests.vendorId, vendorId)));
  if (!q) return null;
  const b = q.brief as Brief;
  const ins = b[`inspiration_${q.r.area}`];
  const items = await deps.db.select().from(quoteItems).where(eq(quoteItems.quoteRequestId, requestId)).orderBy(asc(quoteItems.createdAt));
  const cake = q.r.area === "cake" && b.cake ? [b.cake.style === "cupcakes" ? "cupcakes" : `${b.cake.style} cake`, b.cake.flavours?.join(" or "), b.cake.diet?.join(", ").replace(/_/g, "-")].filter(Boolean).join(", ") : null;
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
    sizes: SIZES[q.r.area],
    answered: items.map((i) => ({ photoId: i.inspirationPhotoId, answer: i.answer, changes: i.changes, closeness: i.closeness, backdropCents: i.backdropCents, fullCents: i.fullCents, cakeCents: i.cakeCents })),
  };
}

/** The pro's highest public price in that area's category, or null when none is on file. */
async function maxPublicCents(deps: QuoteDeps, vendorId: string, area: PhotoArea): Promise<number | null> {
  const offers = await loadOffers(deps.db, { includeSample: true });
  const prices = offers.filter((o) => o.vendorId === vendorId && o.service === AREA_TO_SERVICE[area] && o.pkg.publicPriceCents).map((o) => o.pkg.publicPriceCents!);
  return prices.length ? Math.max(...prices) : null;
}

export type QuoteResult = { ok: true } | { ok: false; reason: string };

/** The pro's answer, by tap. Checked by code; a price above their public prices waits for the founder. */
export async function submitQuote(deps: QuoteDeps, vendorId: string, input: { requestId: string; version: number; items: QuoteItemInput[] }): Promise<QuoteResult> {
  const view = await proQuote(deps, vendorId, input.requestId);
  if (!view) return { ok: false, reason: "That request isn't yours." };
  if (view.state !== "SENT") return { ok: false, reason: "This request is already closed. Thank you." };
  const live = await deps.db.select({ id: inspirationPhotos.id }).from(inspirationPhotos).where(inArray(inspirationPhotos.id, view.photos.length ? view.photos.map((p) => p.id) : ["00000000-0000-0000-0000-000000000000"]));
  const photoIds = view.photos.map((p) => p.id).filter((id) => live.some((l) => l.id === id));
  const checked = checkQuote({ items: input.items }, { area: view.area, photoIds, maxPublicCents: await maxPublicCents(deps, vendorId, view.area) }, deps.config);
  if (!checked.ok) return checked;
  try {
    await deps.db.transaction(async (tx) => {
      await transition(tx as unknown as Database, {
        entity: "quote_request",
        id: input.requestId,
        to: "ANSWERED",
        actor: "vendor",
        expectedVersion: input.version,
        reason: "pro sent a quote",
        set: { answeredAt: deps.clock.now(), freeThatDay: true, needsFounderOk: checked.needsFounderOk },
      });
      await tx.insert(quoteItems).values(
        checked.items.map((i) => ({ quoteRequestId: input.requestId, inspirationPhotoId: i.photoId, answer: i.answer, changes: i.changes, closeness: i.closeness, backdropCents: i.backdropCents, fullCents: i.fullCents, cakeCents: i.cakeCents })),
      );
    });
  } catch {
    return { ok: false, reason: "This request changed while you were answering. Please reload and try again." };
  }
  // Flow 10 part 3: while the founder reviews, the package takes code's pick among the quotes so far.
  const [rq] = await deps.db.select({ bookingId: quoteRequests.bookingId }).from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
  await applyQuotePick(deps, rq.bookingId, view.area);
  if (checked.needsFounderOk) {
    const [r] = await deps.db.select({ bookingId: quoteRequests.bookingId }).from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
    const ref = bookingRef(deps.config, r.bookingId);
    for (const to of opsAlertEmails()) {
      await deps.send.email({ to, template: "quote_price_check", subject: `Quote above public price for #${ref}`, body: `A ${AREA_WORD[view.area]} quote for #${ref} is above that pro's public prices. It stays hidden from the family until you OK it: ${SITE_URL}/ops/review/${r.bookingId}` });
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
    .where(and(eq(quoteRequests.id, requestId), eq(quoteRequests.vendorId, vendorId), eq(inspirationPhotos.id, photoId)));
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
    items: items
      .filter((i) => i.quoteRequestId === r.id)
      .map((i) => ({ photoId: i.inspirationPhotoId, answer: i.answer, changes: i.changes, closeness: i.closeness, backdropCents: i.backdropCents, fullCents: i.fullCents, cakeCents: i.cakeCents })),
  }));
}

/** The founder OKs a price above the pro's public prices (hard rule 11), logged with who and when. */
export async function okQuotePrice(deps: Pick<QuoteDeps, "db" | "clock">, input: { requestId: string; actor: string }): Promise<QuoteResult> {
  const [r] = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.id, input.requestId));
  if (!r || r.state !== "ANSWERED" || !r.needsFounderOk) return { ok: false, reason: "Nothing to OK on that quote." };
  if (r.founderOkAt) return { ok: true };
  await deps.db.update(quoteRequests).set({ founderOkAt: deps.clock.now(), founderOkBy: input.actor }).where(eq(quoteRequests.id, r.id));
  return { ok: true };
}
