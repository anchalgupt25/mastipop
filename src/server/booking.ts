// After the package (flow 03): Hold my date → the founder approves → each pro confirms → Book with the
// 20/50/30 Zelle plan → payments recorded by the founder. Every state change goes through transition().
// Code decides every amount and time; screens and Mia only show them.
import { needsSize } from "@/package/build";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Senders } from "@/adapters";
import { opsEmails } from "@/auth/ops";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, hosts, jobs, payments, vendors } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { logFunnel } from "@/intake/funnel";
import { scheduleJob, type JobRow } from "@/jobs";
import { paymentSchedule } from "@/money";
import { latestSnapshot } from "@/package/store";
import { transition } from "@/state/transition";
import { friendlyDate, friendlyLocal, type Clock } from "@/time";
import { SITE_URL } from "@/site";

export interface BookingDeps {
  db: Database;
  clock: Clock;
  config: Config;
  send: Senders;
}

export const HOLD_EXPIRY_JOB = "booking_hold_expiry";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

async function bookingRow(db: Database, id: string) {
  const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
  if (!b) throw new Error("booking not found");
  return b;
}

export type StepResult = { ok: true } | { ok: false; reason: string };

// ---------- host: Hold my date ----------

export async function holdDate(deps: BookingDeps, input: { bookingId: string; sessionId: string; hostId?: string | null }): Promise<StepResult> {
  const b = await bookingRow(deps.db, input.bookingId);
  if (b.state !== "PACKAGE_SHOWN") return { ok: false, reason: "Your date is already held." };
  const snap = await latestSnapshot(deps.db, input.bookingId);
  if (!snap) return { ok: false, reason: "There's no package to hold yet." };
  const unsized = snap.lines.find(needsSize);
  if (unsized) return { ok: false, reason: `Pick a size for your ${unsized.label.toLowerCase()} first.` };
  const now = deps.clock.now();
  const promisedAt = new Date(now.getTime() + deps.config.timers.promise_hours_after_hold * 3_600_000);
  const ref = `${deps.config.host_payments.memo_prefix}${input.bookingId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  await transition(deps.db, {
    entity: "booking",
    id: input.bookingId,
    to: "HELD",
    actor: "host",
    expectedVersion: b.version,
    reason: "Hold my date",
    payload: { snapshot_version: snap.version, total_cents: snap.totalCents },
    set: { heldAt: now, heldVersion: snap.version, promisedAt, ref },
  });
  await logFunnel(deps.db, { sessionId: input.sessionId, bookingId: input.bookingId, hostId: input.hostId ?? undefined, event: "hold_tap", props: { count: snap.lines.length }, source: "server", at: now });
  // The pilot: the founder confirms pros by phone, so a hold is an email to the founder (decisions 2026-11-12).
  const brief = b.brief as Brief;
  const lines = snap.lines.map((l) => `- ${l.label}: ${l.name} from ${l.displayName}${l.sample ? " (sample pro)" : ""}, ${money(l.hostLineCents)} (pro gets ${money(l.vendorOfferCents)})`).join("\n");
  for (const to of opsEmails()) {
    await deps.send.email({
      to,
      template: "package_held",
      subject: `Held: ${brief.date ? friendlyDate(brief.date) : "party"} in ${brief.zip ?? "?"}, ${money(snap.totalCents)}`,
      body: `A host held their date. Confirm by ${friendlyLocal(promisedAt, deps.config)}.\n\n${lines}\n\nTotal ${money(snap.totalCents)}.\n\nApprove and confirm pros: ${SITE_URL}/ops/bookings`,
    });
  }
  return { ok: true };
}

// ---------- founder: approve, then confirm each pro ----------

export async function approvePackage(deps: BookingDeps, bookingId: string, actor: string): Promise<StepResult> {
  const b = await bookingRow(deps.db, bookingId);
  if (b.state !== "HELD") return { ok: false, reason: "Only a held package can be approved." };
  const snap = await latestSnapshot(deps.db, bookingId);
  if (!snap || snap.version !== b.heldVersion) return { ok: false, reason: "The held package isn't the latest; ask the host to hold again." };
  await deps.db.transaction(async (tx) => {
    const db = tx as unknown as Database;
    const approved = await transition(db, { entity: "booking", id: bookingId, to: "APPROVED", actor: "founder", expectedVersion: b.version, reason: `Approved in /ops by ${actor}` });
    await transition(db, { entity: "booking", id: bookingId, to: "SOURCING", actor: "founder", expectedVersion: approved.version, reason: "Asking pros" });
    for (const l of snap.lines) {
      const [j] = await tx
        .insert(jobs)
        .values({ bookingId, category: l.area, vendorId: l.vendorId, vendorPackageId: l.pkgId, name: l.name, hostLineCents: l.hostLineCents, vendorOfferCents: l.vendorOfferCents, paidDirect: l.paidDirect })
        .returning({ id: jobs.id, version: jobs.version });
      await transition(db, { entity: "job", id: j.id, to: "SOURCING", actor: "founder", expectedVersion: j.version, reason: "Package approved" });
    }
  });
  return { ok: true };
}

/** The founder heard yes from a pro (by phone in the pilot). When every pro has said yes, the date is held for the host to book. */
export async function confirmPro(deps: BookingDeps, jobId: string, actor: string): Promise<StepResult> {
  const [j] = await deps.db.select().from(jobs).where(eq(jobs.id, jobId));
  if (!j) return { ok: false, reason: "No such job." };
  if (j.state !== "SOURCING") return { ok: false, reason: "That pro is already confirmed." };
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const db = tx as unknown as Database;
    await transition(db, { entity: "job", id: jobId, to: "HELD", actor: "founder", expectedVersion: j.version, reason: `Pro said yes (recorded by ${actor})`, set: { confirmedAt: now } });
    const all = await tx.select({ state: jobs.state }).from(jobs).where(eq(jobs.bookingId, j.bookingId));
    if (all.every((x) => x.state === "HELD")) {
      const [b] = await tx.select().from(bookings).where(eq(bookings.id, j.bookingId));
      const holdUntil = new Date(now.getTime() + deps.config.timers.hold_after_all_confirmed_hours * 3_600_000);
      await transition(db, { entity: "booking", id: j.bookingId, to: "CONFIRMED", actor: "system", expectedVersion: b.version, reason: "Every pro said yes", set: { confirmedAt: now, holdUntil } });
      await scheduleJob(db, { kind: HOLD_EXPIRY_JOB, entity: "booking", entityId: j.bookingId, runAt: holdUntil });
    }
  });
  return { ok: true };
}

/** Timer: 48 h after every pro said yes, an unbooked date is let go. */
export function holdExpiryHandler(deps: Pick<BookingDeps, "db" | "clock">) {
  return async (job: JobRow) => {
    if (!job.entityId) return;
    const b = await bookingRow(deps.db, job.entityId);
    if (b.state !== "CONFIRMED" || !b.holdUntil || b.holdUntil > deps.clock.now()) return;
    await transition(deps.db, { entity: "booking", id: b.id, to: "EXPIRED", actor: "system", expectedVersion: b.version, reason: "Not booked within the hold" });
  };
}

// ---------- host: Book ----------

/** The host's payment plan on what MastiPop collects (a Class A cake is paid to the baker directly). */
export function planFor(collectedCents: number, partyDate: string, bookedAt: Date, cfg: Config) {
  return paymentSchedule(collectedCents, { partyDate, bookedAt }, cfg);
}

export async function book(deps: BookingDeps, input: { bookingId: string; sessionId: string; hostId?: string | null }): Promise<StepResult> {
  const b = await bookingRow(deps.db, input.bookingId);
  if (b.state === "BOOKED") return { ok: true };
  if (b.state !== "CONFIRMED") return { ok: false, reason: "Your pros haven't all confirmed yet." };
  if (b.holdUntil && b.holdUntil <= deps.clock.now()) return { ok: false, reason: "The hold on your date has ended. Ask Mia to check your pros again." };
  if (b.venueStatus !== "booked") return { ok: false, reason: "First, add your booked venue's address." };
  const snap = await latestSnapshot(deps.db, input.bookingId);
  if (!snap || !b.partyDate) return { ok: false, reason: "Something's missing from your package." };
  const now = deps.clock.now();
  const partyDate = String(b.partyDate);
  await deps.db.transaction(async (tx) => {
    const db = tx as unknown as Database;
    await transition(db, { entity: "booking", id: input.bookingId, to: "BOOKED", actor: "host", expectedVersion: b.version, reason: "Book", set: { bookedAt: now } });
    const js = await tx.select().from(jobs).where(eq(jobs.bookingId, input.bookingId));
    for (const j of js) await transition(db, { entity: "job", id: j.id, to: "BOOKED", actor: "system", expectedVersion: j.version, reason: "Host booked" });
    for (const i of planFor(snap.collectedCents, partyDate, now, deps.config)) {
      await tx.insert(payments).values({ bookingId: input.bookingId, kind: i.kind, payee: "mastipop", amountCents: i.amountCents, dueAt: i.dueAt, ...(i.kind === "deposit" ? { hostConfirmedAt: now } : {}) });
    }
    for (const j of js.filter((x) => x.paidDirect)) {
      await tx.insert(payments).values({ bookingId: input.bookingId, jobId: j.id, kind: "direct", payee: "vendor_direct", amountCents: j.hostLineCents ?? 0, dueAt: now });
    }
  });
  await logFunnel(deps.db, { sessionId: input.sessionId, bookingId: input.bookingId, hostId: input.hostId ?? undefined, event: "book_tap", props: {}, source: "server", at: now });
  // Receipt: payment plan, Zelle details and cancellation rules (message-templates: booking_receipt).
  const [h] = b.hostId ? await deps.db.select({ email: hosts.email }).from(hosts).where(eq(hosts.id, b.hostId)) : [];
  if (h?.email) {
    const plan = planFor(snap.collectedCents, partyDate, now, deps.config);
    const brief = b.brief as Brief;
    const who = brief.child?.names?.[0] ? `${brief.child.names[0]}'s party` : "Your party";
    await deps.send.email({
      to: h.email,
      template: "booking_receipt",
      subject: `${who} is booked`,
      body: [
        `${who} on ${friendlyDate(partyDate)} is booked. Thank you.`,
        "",
        "Your payment plan, by Zelle:",
        ...plan.map((p) => `- ${money(p.amountCents)}: ${p.kind === "deposit" ? "now" : `by ${friendlyLocal(p.dueAt, deps.config)}`}`),
        snap.paidDirectCents ? `Your cake (${money(snap.paidDirectCents)}) is paid to your baker directly.` : "",
        "",
        deps.config.host_payments.zelle_to ? `Send to ${deps.config.host_payments.zelle_to} with the memo ${b.ref}.` : `Use the memo ${b.ref}. Mia will send the Zelle details.`,
        `If plans change: full refund within ${deps.config.cancellation.full_refund_within_hours_of_booking} hours of booking.`,
        "",
        `${SITE_URL}/plan/package`,
      ]
        .filter((x) => x !== null)
        .join("\n"),
    });
  }
  return { ok: true };
}

/** Host: "I've paid my baker". */
export async function hostPaidBaker(deps: BookingDeps, bookingId: string): Promise<StepResult> {
  await deps.db
    .update(payments)
    .set({ hostConfirmedAt: deps.clock.now() })
    .where(and(eq(payments.bookingId, bookingId), eq(payments.kind, "direct")));
  return { ok: true };
}

// ---------- founder: the money ledger ----------

/** Record a host payment. The reference (Zelle confirmation) is required; the amount must be the amount due. */
export async function recordPayment(deps: BookingDeps, input: { paymentId: string; reference: string; amountCents: number; actor: string }): Promise<StepResult> {
  const [p] = await deps.db.select().from(payments).where(eq(payments.id, input.paymentId));
  if (!p) return { ok: false, reason: "No such payment." };
  if (p.status === "received") return { ok: false, reason: "Already recorded." };
  const ref = input.reference.trim();
  if (!ref) return { ok: false, reason: "Add the Zelle confirmation number." };
  if (input.amountCents !== p.amountCents) return { ok: false, reason: `The amount due is ${money(p.amountCents)}. Record that, or add a note.` };
  const now = deps.clock.now();
  await deps.db
    .update(payments)
    .set({
      status: "received",
      reference: ref.slice(0, 100),
      receivedAt: now,
      recordedBy: input.actor,
      ...(p.payee === "vendor_direct" ? { vendorConfirmedAt: now } : {}),
    })
    .where(eq(payments.id, p.id));
  return { ok: true };
}

// ---------- reading ----------

export interface ProgressLine {
  jobId: string;
  area: string;
  name: string | null;
  state: string;
  vendor: string | null;
  sample: boolean;
  hostLineCents: number | null;
  vendorOfferCents: number | null;
  paidDirect: boolean;
}

export async function bookingJobs(db: Database, bookingId: string): Promise<ProgressLine[]> {
  const rows = await db
    .select({ j: jobs, name: vendors.businessName, display: vendors.displayName, sample: vendors.sample })
    .from(jobs)
    .leftJoin(vendors, eq(vendors.id, jobs.vendorId))
    .where(eq(jobs.bookingId, bookingId))
    .orderBy(asc(jobs.createdAt));
  return rows.map(({ j, name, display, sample }) => ({
    jobId: j.id,
    area: j.category,
    name: j.name,
    state: j.state,
    vendor: name ?? display,
    sample: !!sample,
    hostLineCents: j.hostLineCents,
    vendorOfferCents: j.vendorOfferCents,
    paidDirect: j.paidDirect,
  }));
}

export async function bookingPayments(db: Database, bookingIds: string[]) {
  if (!bookingIds.length) return [];
  return db.select().from(payments).where(inArray(payments.bookingId, bookingIds)).orderBy(asc(payments.dueAt));
}

/**
 * Makeup and hair pros the family visits before the party: name, city and address. Only once booked
 * (hard rule 5's second exception, decisions 2026-12-07). Never their phone or email.
 */
export async function studioVisits(db: Database, bookingId: string) {
  const [b] = await db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b || !BOOKED_STATES.includes(b.state)) return [];
  const rows = await db
    .select({ area: jobs.category, name: vendors.displayName, business: vendors.businessName, city: vendors.city, address: vendors.studioAddress })
    .from(jobs)
    .innerJoin(vendors, eq(vendors.id, jobs.vendorId))
    .where(and(eq(jobs.bookingId, bookingId), inArray(jobs.category, ["makeup", "hair"]), inArray(jobs.state, ["HELD", "BOOKED"])))
    .orderBy(asc(jobs.createdAt));
  return rows.map((r) => ({ area: r.area as "makeup" | "hair", name: r.name ?? r.business ?? "Your pro", city: r.city, address: r.address }));
}

const BOOKED_STATES = ["BOOKED", "DETAILS_LOCKED", "PARTY_DAY", "COMPLETED", "CLOSED"];

/** A Class A baker's name, amount and Zelle, for Pay your baker. Only once booked (hard rule 5's one exception). */
export async function bakerToPay(db: Database, bookingId: string) {
  const [b] = await db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, bookingId));
  if (!b || !BOOKED_STATES.includes(b.state)) return null;
  const [row] = await db
    .select({ name: vendors.displayName, zelle: vendors.zelle, p: payments })
    .from(payments)
    .innerJoin(jobs, eq(jobs.id, payments.jobId))
    .innerJoin(vendors, eq(vendors.id, jobs.vendorId))
    .where(and(eq(payments.bookingId, bookingId), eq(payments.kind, "direct")));
  if (!row) return null;
  return { name: row.name ?? "Your baker", zelle: row.zelle, amountCents: row.p.amountCents, hostPaid: !!row.p.hostConfirmedAt, bakerReceived: !!row.p.vendorConfirmedAt };
}

