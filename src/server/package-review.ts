// Founder review of each package before the parent sees it (decisions 2026-12-10). Mia's first pick
// (the builder) waits in PACKAGE_REVIEW; the founder gets an email (and a text once texting is set up),
// reminders until they act, can assign, replace or remove a pro per area, then approves it for the
// parent. Every founder decision is logged in package_decisions with what they saw, so Mia can learn
// what MastiPop picks. Code decides every price; the founder only chooses among priced options.
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Senders } from "@/adapters";
import { opsAlertEmails } from "@/auth/ops";
import { createResumeLink } from "@/auth/host";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, hosts, intakeSessions, jobs, packageDecisions, packageSnapshots, vendorServices, vendors } from "@/db/schema";
import type { Brief, Category, PhotoArea } from "@/intake/fields";
import { CATEGORIES, PHOTO_AREAS } from "@/intake/fields";
import { quotePick } from "./quote-pick";
import { logFunnel } from "@/intake/funnel";
import { scheduleJob, type JobRow } from "@/jobs";
import { AREA_LABEL, AREA_TO_SERVICE } from "@/package/areas";
import { candidatesFor, clearLine, setLine, type BuiltPackage, type Candidate, type PricedOption } from "@/package/build";
import { busyVendorIds, latestSnapshot, loadOffers, saveSnapshot, type Snapshot } from "@/package/store";
import { cityForZip } from "@/geo/zip-city";
import { DECISION_REASONS } from "@/ops/pro-tags";
import { SITE_URL } from "@/site";
import { transition } from "@/state/transition";
import { afterQuietHours, friendlyDate, friendlyLocal, localDate, type Clock } from "@/time";

export interface ReviewDeps {
  db: Database;
  clock: Clock;
  config: Config;
  send: Senders;
  /** Sample pros allowed (never on the live site). */
  includeSample?: boolean;
}

export const REVIEW_REMINDER_JOB = "package_review_reminder";


const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Who hears about reviews: OPS_ALERT_EMAILS, else the /ops allow-list (lives in auth/ops.ts). */
export { opsAlertEmails };

/** The founder's phone for review texts (E.164, e.g. +16695550100). Never in git. */
export function opsAlertPhone(env: Record<string, string | undefined> = process.env): string | null {
  const p = (env.OPS_ALERT_PHONE ?? "").replace(/[^\d+]/g, "");
  if (!p) return null;
  return p.startsWith("+") ? p : p.length === 10 ? `+1${p}` : `+${p}`;
}

export const bookingRef = (cfg: Config, bookingId: string) => `${cfg.host_payments.memo_prefix}${bookingId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

/** When a reminder may go: due time pushed past the quiet hours (11:30 pm to 8 am by default). */
export function reminderSendTime(due: Date, cfg: Config): Date {
  return afterQuietHours(due, cfg.package_review.quiet_from, cfg.package_review.quiet_until, cfg);
}

/**
 * Mia's first pick is saved; the booking waits for the founder. Called inside openPackage when
 * review is on. Sends the first alert at once by email, and schedules the first reminder.
 */
export async function startReview(deps: ReviewDeps, input: { bookingId: string; version: number; built: BuiltPackage }): Promise<{ dueAt: Date }> {
  const { db, config: cfg } = deps;
  const now = deps.clock.now();
  const dueAt = new Date(now.getTime() + cfg.package_review.host_promise_hours * 3_600_000);
  const ref = bookingRef(cfg, input.bookingId);
  await saveSnapshot(db, input.bookingId, input.built, 1);
  await transition(db, {
    entity: "booking",
    id: input.bookingId,
    to: "PACKAGE_REVIEW",
    actor: "system",
    expectedVersion: input.version,
    reason: "Mia's first pick, waiting for the founder",
    payload: { total_cents: input.built.totalCents },
    set: { reviewStartedAt: now, reviewDueAt: dueAt, ref },
  });
  await alertFounder(deps, input.bookingId, "new");
  const first = new Date(now.getTime() + cfg.package_review.first_reminder_hours * 3_600_000);
  await scheduleJob(db, { kind: REVIEW_REMINDER_JOB, entity: "booking", entityId: input.bookingId, runAt: reminderSendTime(first, cfg), payload: { due: first.toISOString(), n: 1 } });
  return { dueAt };
}

async function alertFounder(deps: ReviewDeps, bookingId: string, kind: "new" | "reminder", n = 0) {
  const { db, config: cfg } = deps;
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  const snap = await latestSnapshot(db, bookingId);
  if (!b || !snap) return;
  const brief = b.brief as Brief;
  const ref = b.ref ?? bookingRef(cfg, bookingId);
  const link = `${SITE_URL}/ops/bookings/${bookingId}`;
  const due = b.reviewDueAt ? friendlyLocal(b.reviewDueAt, cfg) : "soon";
  const late = b.reviewDueAt && b.reviewDueAt <= deps.clock.now();
  const party = `${brief.date ? friendlyDate(brief.date) : "date not set"}${cityForZip(brief.zip) ? ` in ${cityForZip(brief.zip)}` : ""}`;
  const lines = snap.lines.map((l) => `- ${l.label}: ${l.displayName}${l.sample ? " (sample pro)" : ""}, ${l.name}, ${money(l.hostLineCents)}`);
  const missing = snap.leftOut.filter((l) => l.reason === "no_pro").map((l) => `- ${AREA_LABEL[l.area]}: no pro yet. Please assign one.`);
  const subject =
    kind === "new" ? `Review package #${ref}: ${party}` : late ? `Overdue: package #${ref} (parent was promised it by ${due})` : `Reminder ${n}: package #${ref} is waiting for you`;
  const body = [
    kind === "new" ? `Mia picked pros for booking #${ref} (${party}). Check them before the parent sees the package.` : `Booking #${ref} (${party}) is still waiting for your review.`,
    `The parent was told they'd have their package by ${due}.`,
    "",
    ...lines,
    ...missing,
    "",
    `Total ${money(snap.totalCents)}${snap.budgetCents ? ` (budget ${money(snap.budgetCents)})` : ""}.`,
    "",
    `Review, change pros and approve: ${link}`,
  ].join("\n");
  for (const to of opsAlertEmails()) await deps.send.email({ to, template: kind === "new" ? "package_review_new" : "package_review_reminder", subject, body });
  const phone = opsAlertPhone();
  if (phone) await deps.send.sms({ to: phone, template: kind === "new" ? "package_review_new" : "package_review_reminder", body: `MastiPop: ${kind === "new" ? "review" : late ? "overdue," : "reminder,"} package #${ref}. Parent promised it by ${due}. ${link}` });
}

/** Timer: remind the founder until the package is approved; 8 h after it started, then every 4 h. */
export function reviewReminderHandler(deps: ReviewDeps) {
  return async (job: JobRow) => {
    if (!job.entityId) return;
    const [b] = await deps.db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, job.entityId));
    if (b?.state !== "PACKAGE_REVIEW") return;
    const p = (job.payload ?? {}) as { due?: string; n?: number };
    const n = p.n ?? 1;
    await alertFounder(deps, job.entityId, "reminder", n);
    const nominal = new Date((p.due ? Date.parse(p.due) : deps.clock.now().getTime()) + deps.config.package_review.reminder_every_hours * 3_600_000);
    // Never schedule into the past (a late run catches up from now).
    const next = nominal > deps.clock.now() ? nominal : new Date(deps.clock.now().getTime() + deps.config.package_review.reminder_every_hours * 3_600_000);
    await scheduleJob(deps.db, { kind: REVIEW_REMINDER_JOB, entity: "booking", entityId: job.entityId, runAt: reminderSendTime(next, deps.config), payload: { due: next.toISOString(), n: n + 1 } });
  };
}

// ---------- the founder's review screen ----------

export interface ReviewArea {
  area: Category;
  label: string;
  /** The current pick, or null when no pro is assigned yet. */
  current: (PricedOption & { level: string | null; tags: string[] }) | null;
  /** Mia's first pick for this area (version 1), to show what changed. */
  miaPick: { vendor: string; name: string } | null;
  candidates: (Candidate & { level: string | null; tags: string[] })[];
  /** After the hold: the job's state for this area. */
  jobState: string | null;
}

import { quotesForBooking, type OpsQuote } from "./quotes";

export interface ReviewView {
  id: string;
  ref: string;
  state: string;
  /** Planned through a private tester link (decisions 2026-12-22). */
  testRun: boolean;
  brief: Brief;
  hostEmail: string | null;
  reviewDueText: string | null;
  approvedText: string | null;
  snapshotVersion: number;
  totalCents: number;
  budgetCents: number | null;
  areas: ReviewArea[];
  decisions: { at: string; actor: string; action: string; area: string | null; from: string | null; to: string | null; reasons: string[]; note: string | null }[];
  /** Assign or replace allowed in this state; after the hold, only at the same price or less. */
  canChange: boolean;
  afterHold: boolean;
  /** Flow 10: quotes from pros on the family's pictures. */
  quotes: OpsQuote[];
  /** Flow 10 part 3: code's pick per area among the quotes the family may see, and why. */
  quotePicks: Partial<Record<PhotoArea, { requestId: string; photoId: string; reason: string }>>;
  /** The quote each line is built from now, if any. */
  inPackage: Partial<Record<PhotoArea, { requestId: string; photoId: string; size: string | null }>>;
  /** Principal model: a line keeping less than this share of the family's price is flagged. */
  marginFloorPct: number;
}

const CHANGE_BEFORE_HOLD = ["PACKAGE_REVIEW", "PACKAGE_SHOWN"];
/** After the hold, before every pro has said yes: a pro can still be swapped, never for more money. */
const CHANGE_AFTER_HOLD = ["HELD", "SOURCING", "NEEDS_ATTENTION"];

async function tagsByVendor(db: Database, vendorIds: string[]) {
  if (!vendorIds.length) return new Map<string, { level: string | null; tags: string[] }>();
  const rows = await db.select({ vendorId: vendorServices.vendorId, category: vendorServices.category, level: vendorServices.level, tags: vendorServices.tags }).from(vendorServices).where(inArray(vendorServices.vendorId, vendorIds));
  return new Map(rows.map((r) => [`${r.vendorId}:${r.category}`, { level: r.level, tags: r.tags }]));
}

async function buildCtx(deps: Pick<ReviewDeps, "db" | "clock" | "config">, bookingId: string, brief: Brief, timeOfDay: string | null) {
  return { today: localDate(deps.clock.now(), deps.config), config: deps.config, busyVendorIds: await busyVendorIds(deps.db, { date: brief.date, timeOfDay, bookingId }) };
}

export async function reviewView(deps: ReviewDeps, bookingId: string): Promise<ReviewView | null> {
  const { db, config: cfg } = deps;
  const [row] = await db.select({ b: bookings, email: hosts.email }).from(bookings).leftJoin(hosts, eq(hosts.id, bookings.hostId)).where(eq(bookings.id, bookingId));
  if (!row) return null;
  const b = row.b;
  const snap = await latestSnapshot(db, bookingId);
  if (!snap) return null;
  const brief = b.brief as Brief;
  const v1 = await snapshotVersion(db, bookingId, 1);
  const offers = await loadOffers(db, { includeSample: !!deps.includeSample });
  const ctx = await buildCtx(deps, bookingId, brief, b.timeOfDay);
  const asked = new Set<Category>([...snap.lines.map((l) => l.area), ...snap.leftOut.filter((l) => l.reason === "no_pro").map((l) => l.area)]);
  const js = await db.select().from(jobs).where(eq(jobs.bookingId, bookingId)).orderBy(asc(jobs.createdAt));
  const allVendorIds = [...new Set(offers.map((o) => o.vendorId))];
  const meta = await tagsByVendor(db, allVendorIds);
  const metaOf = (vendorId: string, area: Category) => meta.get(`${vendorId}:${AREA_TO_SERVICE[area]}`) ?? { level: null, tags: [] };
  const areas: ReviewArea[] = CATEGORIES.filter((a) => asked.has(a)).map((area) => {
    const cur = snap.lines.find((l) => l.area === area) ?? null;
    const mia = v1?.lines.find((l) => l.area === area) ?? null;
    const live = js.filter((j) => j.category === area && j.state !== "CANCELLED").at(-1);
    return {
      area,
      label: AREA_LABEL[area],
      current: cur ? { ...cur, ...metaOf(cur.vendorId, area) } : null,
      miaPick: mia ? { vendor: mia.displayName, name: mia.name } : null,
      candidates: candidatesFor(area, offers, brief, ctx).map((c) => ({ ...c, ...metaOf(c.option.vendorId, area) })),
      jobState: live?.state ?? null,
    };
  });
  const ds = await db
    .select({ d: packageDecisions, fromName: vendors.businessName, fromDisplay: vendors.displayName })
    .from(packageDecisions)
    .leftJoin(vendors, eq(vendors.id, packageDecisions.fromVendorId))
    .where(eq(packageDecisions.bookingId, bookingId))
    .orderBy(desc(packageDecisions.at));
  const toNames = await namesOf(db, ds.map((x) => x.d.toVendorId).filter((x): x is string => !!x));
  return {
    id: b.id,
    ref: b.ref ?? bookingRef(cfg, b.id),
    state: b.state,
    testRun: b.testRun,
    brief,
    hostEmail: row.email,
    reviewDueText: b.reviewDueAt ? friendlyLocal(b.reviewDueAt, cfg) : null,
    approvedText: b.packageApprovedAt ? `${friendlyLocal(b.packageApprovedAt, cfg)} by ${b.packageApprovedBy ?? "the founder"}` : null,
    snapshotVersion: snap.version,
    totalCents: snap.totalCents,
    budgetCents: snap.budgetCents,
    areas,
    decisions: ds.map(({ d, fromName, fromDisplay }) => ({
      at: friendlyLocal(d.at, cfg),
      actor: d.actor,
      action: d.action,
      area: d.area,
      from: fromName ?? fromDisplay ?? null,
      to: d.toVendorId ? (toNames.get(d.toVendorId) ?? null) : null,
      reasons: d.reasons,
      note: d.note,
    })),
    canChange: CHANGE_BEFORE_HOLD.includes(b.state) || CHANGE_AFTER_HOLD.includes(b.state),
    afterHold: CHANGE_AFTER_HOLD.includes(b.state),
    quotes: await quotesForBooking(db, cfg, bookingId),
    marginFloorPct: cfg.pricing.margin_floor_pct,
    ...(await picksFor(deps, bookingId, snap.lines)),
  };
}

async function picksFor(deps: ReviewDeps, bookingId: string, lines: PricedOption[]) {
  const quotePicks: ReviewView["quotePicks"] = {};
  const inPackage: ReviewView["inPackage"] = {};
  for (const area of PHOTO_AREAS) {
    const p = await quotePick(deps, bookingId, area);
    if (p) quotePicks[area] = { requestId: p.requestId, photoId: p.photoId, reason: p.reason };
    const l = lines.find((x) => x.area === area);
    if (l?.quote) inPackage[area] = { requestId: l.quote.requestId, photoId: l.quote.photoId, size: l.size ?? null };
  }
  return { quotePicks, inPackage };
}

async function namesOf(db: Database, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await db.select({ id: vendors.id, b: vendors.businessName, d: vendors.displayName }).from(vendors).where(inArray(vendors.id, ids));
  return new Map(rows.map((r) => [r.id, r.b ?? r.d ?? "A pro"]));
}

async function snapshotVersion(db: Database, bookingId: string, version: number): Promise<Snapshot | null> {
  const latest = await latestSnapshot(db, bookingId);
  if (!latest || latest.version === version) return latest;
  const [row] = await db.select().from(packageSnapshots).where(and(eq(packageSnapshots.bookingId, bookingId), eq(packageSnapshots.version, version)));
  if (!row) return null;
  return { ...latest, version: row.version, createdAt: row.createdAt, lines: row.lines as PricedOption[] };
}

export type ChangeResult = { ok: true } | { ok: false; reason: string };

/**
 * The founder assigns or replaces the pro for one area, or removes it (pkgId null). Saves a new
 * package version and logs the decision. After the hold, only a swap at the same price or less, and
 * the old pro's job is cancelled and the new one asked.
 */
export async function changePro(
  deps: ReviewDeps,
  input: { bookingId: string; area: Category; pkgId: string | null; expectedVersion: number; reasons: string[]; note: string | null; actor: string },
): Promise<ChangeResult> {
  const { db, config: cfg } = deps;
  const [b] = await db.select().from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b) return { ok: false, reason: "No such booking." };
  const afterHold = CHANGE_AFTER_HOLD.includes(b.state);
  if (!CHANGE_BEFORE_HOLD.includes(b.state) && !afterHold) return { ok: false, reason: "Pros can't be changed at this stage from here." };
  const snap = await latestSnapshot(db, input.bookingId);
  if (!snap) return { ok: false, reason: "There's no package yet." };
  if (snap.version !== input.expectedVersion) return { ok: false, reason: "The package changed since you opened it. Here's the latest." };
  const brief = b.brief as Brief;
  const before = snap.lines.find((l) => l.area === input.area) ?? null;

  let next: BuiltPackage;
  let picked: PricedOption | null = null;
  let candidates: Candidate[] = [];
  if (input.pkgId === null) {
    if (afterHold) return { ok: false, reason: "After the hold, swap the pro instead of removing them." };
    if (!before) return { ok: false, reason: "There's no pro on that line." };
    next = clearLine(snap, input.area, cfg);
  } else {
    const offers = await loadOffers(db, { includeSample: !!deps.includeSample });
    candidates = candidatesFor(input.area, offers, brief, await buildCtx(deps, input.bookingId, brief, b.timeOfDay));
    const c = candidates.find((x) => x.option.pkgId === input.pkgId);
    if (!c) return { ok: false, reason: "That option isn't available for this party." };
    if (before?.pkgId === c.option.pkgId) return { ok: false, reason: "That's already the pick." };
    if (afterHold && (!before || c.option.hostLineCents > before.hostLineCents)) {
      return { ok: false, reason: before ? `That costs ${money(c.option.hostLineCents - before.hostLineCents)} more than the parent agreed to. Ask them first.` : "After the hold, a new line needs the parent's OK first." };
    }
    picked = { ...c.option, why: c.option.why.length ? c.option.why : ["Picked for you by the MastiPop team"] };
    next = setLine(snap, picked, cfg);
  }

  try {
    await db.transaction(async (tx) => {
      const t = tx as unknown as Database;
      await saveSnapshot(t, input.bookingId, next, snap.version + 1);
      if (b.state === "HELD") await t.update(bookings).set({ heldVersion: snap.version + 1 }).where(eq(bookings.id, input.bookingId));
      if (afterHold && b.state !== "HELD" && picked) {
        const old = (await t.select().from(jobs).where(and(eq(jobs.bookingId, input.bookingId), eq(jobs.category, input.area)))).filter((j) => j.state !== "CANCELLED");
        for (const j of old) await transition(t, { entity: "job", id: j.id, to: "CANCELLED", actor: "founder", expectedVersion: j.version, reason: `Replaced by ${input.actor}` });
        const [j] = await tx
          .insert(jobs)
          .values({ bookingId: input.bookingId, category: input.area, vendorId: picked.vendorId, vendorPackageId: picked.pkgId, name: picked.name, hostLineCents: picked.hostLineCents, vendorOfferCents: picked.vendorOfferCents, paidDirect: picked.paidDirect })
          .returning({ id: jobs.id, version: jobs.version });
        await transition(t, { entity: "job", id: j.id, to: "SOURCING", actor: "founder", expectedVersion: j.version, reason: "Replacement pro" });
      }
      await tx.insert(packageDecisions).values({
        actor: input.actor,
        bookingId: input.bookingId,
        snapshotVersion: snap.version + 1,
        area: input.area,
        action: input.pkgId === null ? "remove" : before ? "replace" : "assign",
        fromVendorId: before?.vendorId ?? null,
        fromPackageId: before?.pkgId ?? null,
        toVendorId: picked?.vendorId ?? null,
        toPackageId: picked?.pkgId ?? null,
        reasons: input.reasons.filter((r) => (DECISION_REASONS as readonly string[]).includes(r)),
        note: input.note?.trim().slice(0, 500) || null,
        context: learningContext(brief, b.state, before, picked, candidates),
      });
    });
  } catch {
    return { ok: false, reason: "The package changed since you opened it. Here's the latest." };
  }
  return { ok: true };
}

/** What the founder saw when deciding: the party, the old and new pick, and the other choices. */
function learningContext(brief: Brief, state: string, before: PricedOption | null, after: PricedOption | null, candidates: Candidate[]) {
  const brief_ = { occasion: brief.occasion, date: brief.date, zip: brief.zip, kids: brief.kids, theme: brief.theme, age: brief.child?.age_turning, budget_cents: brief.budget_cents, budget_firm: brief.budget_firm, priorities: brief.priorities };
  const short = (o: PricedOption | null) => (o ? { vendor_id: o.vendorId, pkg_id: o.pkgId, name: o.name, host_line_cents: o.hostLineCents, fit: o.fit, style: o.style ?? 0, level_rank: o.levelRank ?? null } : null);
  return { state, brief: brief_, before: short(before), after: short(after), candidates: candidates.map((c) => ({ ...short(c.option), eligible: c.eligible, blockers: c.blockers })) };
}

/** The founder approves the package: the parent gets an email and sees it. */
export async function approveForHost(deps: ReviewDeps, input: { bookingId: string; expectedVersion: number; actor: string; note?: string | null }): Promise<ChangeResult> {
  const { db } = deps;
  const [b] = await db.select().from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b) return { ok: false, reason: "No such booking." };
  if (b.state !== "PACKAGE_REVIEW") return { ok: false, reason: "This package is already with the parent." };
  const snap = await latestSnapshot(db, input.bookingId);
  if (!snap || snap.version !== input.expectedVersion) return { ok: false, reason: "The package changed since you opened it. Here's the latest." };
  if (!snap.lines.length) return { ok: false, reason: "Assign at least one pro first." };
  const now = deps.clock.now();
  await db.transaction(async (tx) => {
    const t = tx as unknown as Database;
    await transition(t, { entity: "booking", id: input.bookingId, to: "PACKAGE_SHOWN", actor: "founder", expectedVersion: b.version, reason: `Approved for the parent by ${input.actor}`, set: { packageApprovedAt: now, packageApprovedBy: input.actor } });
    await tx.insert(packageDecisions).values({
      actor: input.actor,
      bookingId: input.bookingId,
      snapshotVersion: snap.version,
      action: "approve",
      note: input.note?.trim().slice(0, 500) || null,
      context: { changed: snap.version > 1, lines: snap.lines.map((l) => ({ area: l.area, vendor_id: l.vendorId, pkg_id: l.pkgId, host_line_cents: l.hostLineCents })) },
    });
  });
  await tellHost(deps, input.bookingId);
  return { ok: true };
}

/** "Your package is ready": a one-tap link back to it. */
async function tellHost(deps: ReviewDeps, bookingId: string) {
  const [s] = await deps.db.select({ id: intakeSessions.id, email: hosts.email }).from(intakeSessions).innerJoin(hosts, eq(hosts.id, intakeSessions.hostId)).where(eq(intakeSessions.bookingId, bookingId)).orderBy(desc(intakeSessions.createdAt)).limit(1);
  if (!s?.email) return;
  const [b] = await deps.db.select({ brief: bookings.brief }).from(bookings).where(eq(bookings.id, bookingId));
  const names = (b?.brief as Brief | undefined)?.child?.names;
  const { token } = await createResumeLink(deps, { email: s.email, intakeSessionId: s.id });
  await logFunnel(deps.db, { sessionId: s.id, bookingId, event: "package_review_approved", props: {}, source: "server", at: deps.clock.now() });
  await deps.send.email({
    to: s.email,
    template: "package_ready",
    subject: names?.length ? `Your package for ${names.join(" and ")}'s party is ready` : "Your party package is ready",
    body: `Mia and the MastiPop team have put your package together. Every pro is vetted, and you pay what the pros charge.\n\nSee your package: ${SITE_URL}/plan/r/${token}?to=package\n\nThe link works once. You can also sign in at ${SITE_URL}/plan with this email.\n\nMia, from MastiPop`,
  });
  // Flow 10 step 12b: a text too, if they asked for one. It points to sign-in, not the one-time link.
  const textMe = (b?.brief as Brief | undefined)?.text_me;
  if (textMe?.wanted) {
    await deps.send.sms({ to: textMe.phone, template: "package_ready", body: `MastiPop: your party package is ready. We've emailed you a link, or sign in at ${SITE_URL}/plan. Reply STOP to opt out.` });
  }
}
