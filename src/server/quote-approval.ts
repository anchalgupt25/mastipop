// The founder approves job asks before they go out (decisions 2026-12-21). When the family confirms,
// Mia plans who to ask and at what price (quotes.ts saves them as DRAFT). The founder is emailed a
// summary at once (OPS_ALERT_EMAILS) with what the family wants, the pros, and the ask each will get;
// reminded at quotes.founder_first_reminder_hours, then every founder_reminder_every_hours; and if
// nobody acts within founder_auto_send_hours, Mia sends them as planned. Before sending, in /ops the
// founder can change a price (up to the family's agreed price, with a reason when it differs from the
// pro's list), remove or add a pro, and add a note the pros see. Every change is in ops_audit.
import { and, asc, eq, inArray, isNull as isNullCol } from "drizzle-orm";
import type { Config } from "@/config";
import { bookings, opsAudit, quoteRequests, vendors, vendorServices, type OfferSize } from "@/db/schema";
import { cityForZip } from "@/geo/zip-city";
import type { Brief, PhotoArea } from "@/intake/fields";
import { scheduleJob, type JobHandler } from "@/jobs";
import { AREA_TO_SERVICE } from "@/package/areas";
import { FIDELITY_FOR_PRO } from "@/quotes/rules";
import { SITE_URL } from "@/site";
import { transition } from "@/state/transition";
import { afterQuietHours, friendlyDate, friendlyLocal } from "@/time";
import { bookingRef, opsAlertEmails } from "./package-review";
import { addDraftAsk, askablePros, jobWords, quoteAreas, sendDraftAsk, type QuoteDeps, type QuoteResult } from "./quotes";

export const ASKS_REMINDER_JOB = "asks_reminder";
export const ASKS_AUTO_SEND_JOB = "asks_auto_send";

const HOUR = 3_600_000;
const NOTE_MAX = 500;
const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const AREA_LABEL: Record<PhotoArea, string> = { decor: "Decor", cake: "Cake" };
const SIZE_SHORT: Record<string, string> = { full_cents: "full set", backdrop_cents: "backdrop and cake stand", cake_cents: "cake" };
const PRIORITY_WORDS: Record<string, string> = { price: "Best price", quality: "Top quality", likeness: "Looking like their pictures", wow: "A wow moment" };
const LEVEL_WORDS: Record<string, string> = { premium: "Premium", standard: "Standard", budget: "Budget", trial: "Trial" };

const quiet = (at: Date, cfg: Config) => afterQuietHours(at, cfg.package_review.quiet_from, cfg.package_review.quiet_until, cfg);
const agreedFor = (brief: Brief, area: PhotoArea) => (brief[`estimate_${area}`] as { agreed_cents?: number } | undefined)?.agreed_cents ?? null;

// ---------- the wait, the emails and the timers ----------

/**
 * Mia's plan is saved: start the wait. Emails the founder at once, schedules the reminders and the
 * auto-send. Safe to call twice (only the first call starts it).
 */
export async function asksReady(deps: QuoteDeps, bookingId: string): Promise<void> {
  const { db, config: cfg } = deps;
  const now = deps.clock.now();
  const autoAt = quiet(new Date(now.getTime() + cfg.quotes.founder_auto_send_hours * HOUR), cfg);
  const [b] = await db
    .update(bookings)
    .set({ asksReadyAt: now, asksAutoSendAt: autoAt })
    .where(and(eq(bookings.id, bookingId), isNullCol(bookings.asksReadyAt)))
    .returning({ id: bookings.id });
  if (!b) return;
  await emailFounder(deps, bookingId, "new");
  await scheduleJob(db, { kind: ASKS_AUTO_SEND_JOB, entity: "booking", entityId: bookingId, runAt: autoAt });
  const first = new Date(now.getTime() + cfg.quotes.founder_first_reminder_hours * HOUR);
  await scheduleReminder(deps, bookingId, first, 1, autoAt);
}


async function scheduleReminder(deps: QuoteDeps, bookingId: string, due: Date, n: number, autoAt: Date) {
  const runAt = quiet(due, deps.config);
  // No reminder at or after the auto-send: by then Mia has sent them.
  if (runAt >= autoAt) return;
  await scheduleJob(deps.db, { kind: ASKS_REMINDER_JOB, entity: "booking", entityId: bookingId, runAt, payload: { due: due.toISOString(), n } });
}

/** Timer: remind the founder while the asks still wait. */
export function asksReminderHandler(deps: QuoteDeps): JobHandler {
  return async (job) => {
    if (!job.entityId) return;
    const [b] = await deps.db.select().from(bookings).where(eq(bookings.id, job.entityId));
    if (!b || b.asksSentAt || !b.asksAutoSendAt || b.state !== "PACKAGE_REVIEW") return;
    const p = (job.payload ?? {}) as { due?: string; n?: number };
    const n = p.n ?? 1;
    await emailFounder(deps, b.id, "reminder", n);
    const base = p.due ? Date.parse(p.due) : deps.clock.now().getTime();
    let next = new Date(base + deps.config.quotes.founder_reminder_every_hours * HOUR);
    if (next <= deps.clock.now()) next = new Date(deps.clock.now().getTime() + deps.config.quotes.founder_reminder_every_hours * HOUR);
    await scheduleReminder(deps, b.id, next, n + 1, b.asksAutoSendAt);
  };
}

/** Timer: nobody sent the asks within founder_auto_send_hours, so Mia sends them as planned. */
export function asksAutoSendHandler(deps: QuoteDeps): JobHandler {
  return async (job) => {
    if (!job.entityId) return;
    await sendAsks(deps, job.entityId, "auto");
  };
}

/**
 * Send every planned ask now. `actor` is the founder's email, or "auto" when the wait ran out.
 * Only the first call sends; later calls (a second tap, the timer after a tap) do nothing.
 */
export async function sendAsks(deps: QuoteDeps, bookingId: string, actor: string | "auto"): Promise<QuoteResult & { sent?: number }> {
  const { db } = deps;
  const [b] = await db.select({ state: bookings.state, sentAt: bookings.asksSentAt }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return { ok: false, reason: "No such booking." };
  if (b.sentAt) return { ok: false, reason: "These asks have already gone out." };
  const drafts = await db.select().from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.state, "DRAFT"))).orderBy(asc(quoteRequests.createdAt));
  // The party moved on without them (package approved by hand, or cancelled): nobody is asked.
  if (b.state !== "PACKAGE_REVIEW") {
    if (actor !== "auto") return { ok: false, reason: "This party is past review, so these asks can't go out now." };
    for (const r of drafts) await transition(db, { entity: "quote_request", id: r.id, to: "CANCELLED", actor: "system", expectedVersion: r.version, reason: "party moved past review before the asks went out" });
    await db.update(bookings).set({ asksSentAt: deps.clock.now(), asksSentBy: "auto" }).where(and(eq(bookings.id, bookingId), isNullCol(bookings.asksSentAt)));
    return { ok: true, sent: 0 };
  }
  // Claim the send, so a tap and the timer at the same moment send once.
  const [claimed] = await db
    .update(bookings)
    .set({ asksSentAt: deps.clock.now(), asksSentBy: actor === "auto" ? "auto" : `founder:${actor}` })
    .where(and(eq(bookings.id, bookingId), isNullCol(bookings.asksSentAt)))
    .returning({ id: bookings.id });
  if (!claimed) return { ok: false, reason: "These asks have already gone out." };
  let sent = 0;
  for (const r of drafts) {
    if (await sendDraftAsk(deps, r.id, actor === "auto" ? "system" : "founder", actor === "auto" ? `no answer from the founder in ${deps.config.quotes.founder_auto_send_hours} hours` : "founder sent")) sent++;
  }
  await db.insert(opsAudit).values({ actor: actor === "auto" ? "system" : actor, action: "send_job_asks", entity: "booking", entityId: bookingId, detail: { sent, auto: actor === "auto" } });
  if (actor === "auto") await emailFounder(deps, bookingId, "auto_sent");
  return { ok: true, sent };
}

async function emailFounder(deps: QuoteDeps, bookingId: string, kind: "new" | "reminder" | "auto_sent", n = 0) {
  const s = await asksSummary(deps, bookingId);
  if (!s) return;
  const auto = s.autoSendAt ? friendlyLocal(s.autoSendAt, deps.config) : "soon";
  const subject =
    kind === "new"
      ? `Approve job asks for #${s.ref}: ${s.party}`
      : kind === "reminder"
        ? `Reminder ${n}: job asks for #${s.ref} are waiting (Mia sends them at ${auto})`
        : `Mia sent the job asks for #${s.ref}`;
  const intro =
    kind === "auto_sent"
      ? [`Nobody sent the job asks for booking #${s.ref} within ${deps.config.quotes.founder_auto_send_hours} hours, so Mia sent them as planned. Here's what went out.`]
      : [
          `Mia has planned the job asks for booking #${s.ref}. Nothing goes to pros until you send them.`,
          `If you don't, Mia sends them as planned at ${auto}.`,
        ];
  const body = [
    ...intro,
    "",
    ...s.lines,
    "",
    kind === "auto_sent" ? `See every answer as it comes in: ${s.link}` : `Change prices, remove or add pros, add a note, and send: ${s.link}`,
  ].join("\n");
  const template = kind === "new" ? "job_asks_review" : kind === "reminder" ? "job_asks_reminder" : "job_asks_auto_sent";
  for (const to of opsAlertEmails()) await deps.send.email({ to, template, subject, body });
}

/** The founder's summary: what the family wants, the pros Mia picked with their prices, and the ask they'll get. */
async function asksSummary(deps: QuoteDeps, bookingId: string): Promise<{ ref: string; party: string; link: string; autoSendAt: Date | null; lines: string[] } | null> {
  const { db, config: cfg } = deps;
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return null;
  const brief = b.brief as Brief;
  const ref = b.ref ?? bookingRef(cfg, bookingId);
  const city = cityForZip(brief.zip);
  const when = `${brief.date ? friendlyDate(brief.date) : "date not set"}${b.timeOfDay ? `, ${b.timeOfDay}` : ""}`;
  const party = `${when}${city ? ` in ${city}` : ""}`;
  const occasion = brief.occasion === "baby_shower" ? "Baby shower" : brief.occasion === "birthday" ? `Birthday${brief.child?.age_turning ? `, turning ${brief.child.age_turning}` : ""}` : "Celebration";
  const plan = await askPlan(deps, bookingId);
  const lines: string[] = [
    "WHAT THE FAMILY WANTS",
    `- ${occasion} · ${party}${brief.kids ? ` · ${brief.kids} kids${brief.kids_ages?.length ? ` (ages ${brief.kids_ages.join(", ")})` : ""}` : ""}${brief.theme ? ` · theme: ${brief.theme}` : ""}`,
  ];
  if (brief.top_priority) lines.push(`- Matters most: ${PRIORITY_WORDS[brief.top_priority.first]}${brief.top_priority.second ? `, then ${PRIORITY_WORDS[brief.top_priority.second].toLowerCase()}` : ""}`);
  lines.push(`- Budget: ${brief.budget_cents ? `${money(brief.budget_cents)} (${brief.budget_firm ? "firm" : "flexible"})` : brief.budget_firm === false ? "flexible, no number" : "not given"} (never shown to pros)`);
  for (const a of plan.areas) {
    const ins = brief[`inspiration_${a.area}`];
    lines.push("", `${AREA_LABEL[a.area].toUpperCase()}`);
    lines.push(`- ${ins?.photos?.length ?? 0} ${ins?.photos?.length === 1 ? "picture" : "pictures"}${ins?.fidelity ? `. ${FIDELITY_FOR_PRO[ins.fidelity]}` : ""}`);
    for (const [i, p] of (ins?.photos ?? []).entries()) if (p.note) lines.push(`  Picture ${i + 1}: "${p.note}"`);
    lines.push(`- Agreed price with the family: ${a.agreedCents ? money(a.agreedCents) : "none yet"}`);
    const live = a.asks.filter((x) => x.state === "DRAFT" || kindSent(x.state));
    if (!live.length) {
      lines.push(`- No pro could be asked. Please add one by hand.`);
      continue;
    }
    if (live.length < cfg.quotes.min_pros_per_category) lines.push(`- Only ${live.length} ${live.length === 1 ? "pro" : "pros"} (we aim for ${cfg.quotes.min_pros_per_category}). Add more if you can.`);
    lines.push(`- Pros Mia will ask (${live.length}):`);
    for (const x of live) {
      const prices = x.offer.map((o) => `${SIZE_SHORT[o.key] ?? o.key} ${money(o.cents)} (their "${o.setup}"${o.listCents != null && o.listCents !== o.cents ? `, changed from ${money(o.listCents)}` : ""})`).join(", ");
      lines.push(`  ${x.vendorName}${x.level ? ` (${LEVEL_WORDS[x.level] ?? x.level})` : ""}${x.sample ? " (sample pro)" : ""}: ${prices}`);
    }
    if (live[0]) lines.push(`- The ask, e.g. to ${live[0].vendorName}: "New ${jobWords(a.area, live[0].offer, brief, b.timeOfDay)}. Are you available?"`);
    if (a.note) lines.push(`- Your note to the pros: "${a.note}"`);
  }
  return { ref, party, link: `${SITE_URL}/ops/bookings/${bookingId}`, autoSendAt: b.asksAutoSendAt, lines };
}

const kindSent = (state: string) => ["SENT", "ANSWERED", "CONFIRMED", "RELEASED"].includes(state);

// ---------- the founder's view and edits ----------

export interface PlannedAsk {
  id: string;
  area: PhotoArea;
  vendorId: string;
  vendorName: string;
  level: string | null;
  tags: string[];
  sample: boolean;
  state: string;
  offer: OfferSize[];
  note: string | null;
}

export interface AskPlan {
  /** Waiting for the founder: the asks can still be changed and sent. */
  waiting: boolean;
  readyAt: Date | null;
  autoSendAt: Date | null;
  sentAt: Date | null;
  sentBy: string | null;
  areas: { area: PhotoArea; agreedCents: number | null; note: string | null; asks: PlannedAsk[]; removed: PlannedAsk[] }[];
}

export async function askPlan(deps: Pick<QuoteDeps, "db" | "config">, bookingId: string): Promise<AskPlan> {
  const { db } = deps;
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  const brief = (b?.brief ?? {}) as Brief;
  const rows = await db
    .select({ r: quoteRequests, business: vendors.businessName, display: vendors.displayName, sample: vendors.sample })
    .from(quoteRequests)
    .innerJoin(vendors, eq(vendors.id, quoteRequests.vendorId))
    .where(eq(quoteRequests.bookingId, bookingId))
    .orderBy(asc(quoteRequests.createdAt), asc(quoteRequests.id));
  const ids = [...new Set(rows.map((x) => x.r.vendorId))];
  const svc = ids.length ? await db.select().from(vendorServices).where(inArray(vendorServices.vendorId, ids)) : [];
  const asks: PlannedAsk[] = rows.map(({ r, business, display, sample }) => {
    const s = svc.find((v) => v.vendorId === r.vendorId && v.category === AREA_TO_SERVICE[r.area]);
    return { id: r.id, area: r.area, vendorId: r.vendorId, vendorName: business ?? display ?? "A pro", level: s?.level ?? null, tags: s?.tags ?? [], sample, state: r.state, offer: r.offerSizes ?? [], note: r.founderNote };
  });
  const areas = [...new Set<PhotoArea>([...quoteAreas(brief), ...asks.map((x) => x.area)])];
  const waiting = !!b && !!b.asksReadyAt && !b.asksSentAt && b.state === "PACKAGE_REVIEW";
  return {
    waiting,
    readyAt: b?.asksReadyAt ?? null,
    autoSendAt: b?.asksAutoSendAt ?? null,
    sentAt: b?.asksSentAt ?? null,
    sentBy: b?.asksSentBy ?? null,
    areas: areas.map((area) => {
      const mine = asks.filter((x) => x.area === area);
      const removed = mine.filter((x) => x.state === "CANCELLED");
      return { area, agreedCents: agreedFor(brief, area), note: mine.find((x) => x.state === "DRAFT")?.note ?? mine.find((x) => x.note)?.note ?? null, asks: mine.filter((x) => !removed.includes(x)), removed };
    }),
  };
}

type Edit = QuoteResult;

async function draftFor(deps: Pick<QuoteDeps, "db">, requestId: string) {
  const [r] = await deps.db.select({ r: quoteRequests, state: bookings.state, sentAt: bookings.asksSentAt }).from(quoteRequests).innerJoin(bookings, eq(bookings.id, quoteRequests.bookingId)).where(eq(quoteRequests.id, requestId));
  if (!r) return { error: "That ask isn't there any more." } as const;
  if (r.r.state !== "DRAFT" || r.sentAt || r.state !== "PACKAGE_REVIEW") return { error: "That ask has already gone out, so it can't be changed." } as const;
  return { r: r.r } as const;
}

/**
 * The founder changes one size's price on a planned ask. Whole dollars or cents, above $0, never above
 * the family's agreed price for that area (MastiPop never pays a pro more than the family pays) or the
 * sanity cap. Any price other than the pro's own list price needs a short reason.
 */
export async function setAskPrice(deps: QuoteDeps, input: { requestId: string; key: OfferSize["key"]; cents: number; note: string; actor: string }): Promise<Edit> {
  const d = await draftFor(deps, input.requestId);
  if ("error" in d) return { ok: false, reason: d.error! };
  const sizes = d.r.offerSizes ?? [];
  const size = sizes.find((s) => s.key === input.key);
  if (!size) return { ok: false, reason: "That size isn't on this ask." };
  const cents = Math.round(Number(input.cents));
  if (!Number.isFinite(cents) || cents <= 0) return { ok: false, reason: "Please enter a price above $0." };
  if (cents > deps.config.quotes.max_price_cents) return { ok: false, reason: `That's above ${money(deps.config.quotes.max_price_cents)}. Please check the price.` };
  const [b] = await deps.db.select({ brief: bookings.brief }).from(bookings).where(eq(bookings.id, d.r.bookingId));
  const agreed = agreedFor(b.brief as Brief, d.r.area);
  if (agreed != null && cents > agreed) return { ok: false, reason: `That's above the ${money(agreed)} the family agreed to, so MastiPop would lose money. Please keep it at ${money(agreed)} or less.` };
  const list = size.listCents ?? size.cents;
  const note = String(input.note ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (cents !== list && note.length < 3) return { ok: false, reason: `This differs from their list price (${money(list)}). Please add a short reason.` };
  const next: OfferSize[] = sizes.map((s) => (s.key !== input.key ? s : cents === list ? { key: s.key, cents, pkgId: s.pkgId, setup: s.setup, by: s.by } : { ...s, cents, listCents: list, note }));
  const [done] = await deps.db
    .update(quoteRequests)
    .set({ offerSizes: next, version: d.r.version + 1, updatedAt: deps.clock.now() })
    .where(and(eq(quoteRequests.id, d.r.id), eq(quoteRequests.version, d.r.version), eq(quoteRequests.state, "DRAFT")))
    .returning({ id: quoteRequests.id });
  if (!done) return { ok: false, reason: "That ask just changed. Please look again." };
  await deps.db.insert(opsAudit).values({ actor: input.actor, action: "job_ask_price", entity: "quote_request", entityId: d.r.id, detail: { key: input.key, from_cents: size.cents, to_cents: cents, list_cents: list, note } });
  return { ok: true };
}

/** The founder takes a pro off the planned asks, with an optional reason. */
export async function removeAsk(deps: QuoteDeps, input: { requestId: string; note: string; actor: string }): Promise<Edit> {
  const d = await draftFor(deps, input.requestId);
  if ("error" in d) return { ok: false, reason: d.error! };
  const note = String(input.note ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  await transition(deps.db, { entity: "quote_request", id: d.r.id, to: "CANCELLED", actor: "founder", expectedVersion: d.r.version, reason: note ? `removed by the founder: ${note}` : "removed by the founder" });
  await deps.db.insert(opsAudit).values({ actor: input.actor, action: "job_ask_remove", entity: "quote_request", entityId: d.r.id, detail: { note } });
  return { ok: true };
}

/** The founder adds an eligible pro to the planned asks; their price comes from their own list, as for Mia's picks. */
export async function addAsk(deps: QuoteDeps, input: { bookingId: string; area: PhotoArea; vendorId: string; actor: string }): Promise<Edit> {
  const plan = await askPlan(deps, input.bookingId);
  if (!plan.waiting) return { ok: false, reason: "These asks have already gone out. New pros are asked from the booking as answers come in." };
  const r = await addDraftAsk(deps, input.bookingId, input.area, input.vendorId);
  if (!r.ok) return r;
  // The area's note goes to the new pro too.
  const note = plan.areas.find((a) => a.area === input.area)?.note ?? null;
  if (note && r.requestId) await deps.db.update(quoteRequests).set({ founderNote: note }).where(eq(quoteRequests.id, r.requestId));
  await deps.db.insert(opsAudit).values({ actor: input.actor, action: "job_ask_add", entity: "quote_request", entityId: r.requestId ?? null, detail: { vendor_id: input.vendorId, area: input.area } });
  return { ok: true };
}

/** The founder's note to every pro asked in one area, shown on the ask in the app and in the email. Empty clears it. */
export async function setAskNote(deps: QuoteDeps, input: { bookingId: string; area: PhotoArea; note: string; actor: string }): Promise<Edit> {
  const plan = await askPlan(deps, input.bookingId);
  if (!plan.waiting) return { ok: false, reason: "These asks have already gone out, so the note can't change." };
  const note = String(input.note ?? "").replace(/[^\S\n]+/g, " ").trim();
  if (note.length > NOTE_MAX) return { ok: false, reason: `Please keep the note under ${NOTE_MAX} characters.` };
  await deps.db
    .update(quoteRequests)
    .set({ founderNote: note || null })
    .where(and(eq(quoteRequests.bookingId, input.bookingId), eq(quoteRequests.area, input.area), eq(quoteRequests.state, "DRAFT")));
  await deps.db.insert(opsAudit).values({ actor: input.actor, action: "job_ask_note", entity: "booking", entityId: input.bookingId, detail: { area: input.area, note } });
  return { ok: true };
}

/** Pros the founder could add for one area: eligible, not asked yet, with level. */
export async function addablePros(deps: QuoteDeps, bookingId: string, area: PhotoArea): Promise<{ vendorId: string; name: string; level: string | null; sample: boolean }[]> {
  const pros = await askablePros(deps, bookingId, area);
  const ids = [...new Set(pros.map((p) => p.vendorId))];
  const svc = ids.length ? await deps.db.select({ vendorId: vendorServices.vendorId, category: vendorServices.category, level: vendorServices.level }).from(vendorServices).where(inArray(vendorServices.vendorId, ids)) : [];
  return ids.map((id) => {
    const p = pros.find((x) => x.vendorId === id)!;
    return { vendorId: id, name: p.displayName, level: svc.find((v) => v.vendorId === id && v.category === AREA_TO_SERVICE[area])?.level ?? null, sample: p.sample };
  });
}
