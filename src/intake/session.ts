// An intake: one booking in INTAKE plus a session the browser keeps (same-device resume).
// Every answer goes through validateAnswer; the booking's brief is the truth.
import { eq, sql } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, hosts, intakeSessions } from "@/db/schema";
import { localDate, type Clock } from "@/time";
import { validateAnswer, type Brief, type Field } from "./fields";
import { logFunnel } from "./funnel";
import { ownsInspiration } from "./inspiration";
import { estimateFor } from "@/server/estimate";
import { nextStep, type Step } from "./steps";

export interface IntakeDeps {
  db: Database;
  clock: Clock;
  config: Config;
}

export interface IntakeState {
  sessionId: string;
  bookingId: string;
  hostId: string | null;
  hostName: string | null;
  brief: Brief;
  step: Step;
  hasEmail: boolean;
  earlySaveDone: boolean;
  intakeCompleted: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Columns kept in step with the brief, so bookings can be queried without opening the jsonb. */
const MIRROR: Partial<Record<Field, keyof typeof bookings.$inferInsert>> = {
  zip: "zip",
  occasion: "occasion",
  date: "partyDate",
  time_of_day: "timeOfDay",
  kids: "kids",
  adults: "adults",
  budget_cents: "budgetCents",
  theme: "theme",
  venue_status: "venueStatus",
};

export async function startIntake(
  deps: IntakeDeps,
  opts: { sessionId?: string; source: string; utm: Record<string, string>; device?: "phone" | "desktop"; hostId?: string; prefill?: Brief; testRun?: boolean },
): Promise<{ sessionId: string; bookingId: string; resumed: boolean }> {
  if (opts.sessionId && UUID.test(opts.sessionId)) {
    const [s] = await deps.db.select().from(intakeSessions).where(eq(intakeSessions.id, opts.sessionId));
    if (s) {
      await deps.db.update(intakeSessions).set({ lastActiveAt: deps.clock.now() }).where(eq(intakeSessions.id, s.id));
      return { sessionId: s.id, bookingId: s.bookingId, resumed: true };
    }
  }
  const [b] = await deps.db
    .insert(bookings)
    .values({ hostId: opts.hostId, brief: (opts.prefill ?? {}) as Record<string, unknown>, testRun: opts.testRun ?? false })
    .returning({ id: bookings.id });
  const [s] = await deps.db
    .insert(intakeSessions)
    .values({ bookingId: b.id, hostId: opts.hostId, source: opts.source, utm: opts.utm, device: opts.device })
    .returning({ id: intakeSessions.id });
  await logFunnel(deps.db, {
    sessionId: s.id,
    bookingId: b.id,
    hostId: opts.hostId,
    event: "intake_start",
    props: { source: opts.source },
    source: "server",
    device: opts.device,
    at: deps.clock.now(),
  });
  return { sessionId: s.id, bookingId: b.id, resumed: false };
}

export async function getIntake(deps: IntakeDeps, sessionId: string): Promise<IntakeState> {
  const [row] = await deps.db
    .select({ s: intakeSessions, brief: bookings.brief, completedAt: bookings.intakeCompletedAt, hostName: hosts.name })
    .from(intakeSessions)
    .innerJoin(bookings, eq(bookings.id, intakeSessions.bookingId))
    .leftJoin(hosts, eq(hosts.id, intakeSessions.hostId))
    .where(eq(intakeSessions.id, sessionId));
  if (!row) throw new Error("intake session not found");
  const brief = row.brief as Brief;
  const hasEmail = row.s.hostId !== null;
  return {
    sessionId,
    bookingId: row.s.bookingId,
    hostId: row.s.hostId,
    hostName: row.hostName ?? null,
    brief,
    hasEmail,
    earlySaveDone: row.s.earlySaveDone,
    intakeCompleted: row.completedAt !== null,
    step: nextStep(brief, { hasEmail, earlySaveDone: row.s.earlySaveDone }),
  };
}

export type AnswerResult = { ok: true; step: Step } | { ok: false; reason: string; step: Step };

export async function answer(
  deps: IntakeDeps,
  input: { sessionId: string; field: string; value?: unknown; skip?: boolean },
): Promise<AnswerResult> {
  const before = await getIntake(deps, input.sessionId);
  const log = (event: "intake_step" | "intake_skip", props: Record<string, string | number>) =>
    logFunnel(deps.db, {
      sessionId: input.sessionId,
      bookingId: before.bookingId,
      hostId: before.hostId ?? undefined,
      event,
      step: before.step.id,
      props,
      source: "server",
      at: deps.clock.now(),
    });

  if (input.skip) {
    // "Not sure yet" applies to the question on screen only, never to one the parent hasn't been asked.
    if (!(before.step.fields as string[]).includes(input.field)) {
      return { ok: false, reason: `Only the current question can be skipped (now: ${before.step.fields.join(", ")}). Ask it instead.`, step: before.step };
    }
    const skipped = [...new Set([...(before.brief.skipped ?? []), input.field])];
    await saveBrief(deps, before.bookingId, { ...before.brief, skipped });
    await log("intake_skip", { field: input.field });
    return { ok: true, step: (await getIntake(deps, input.sessionId)).step };
  }

  const checked = validateAnswer(input.field, input.value, { today: localDate(deps.clock.now(), deps.config), config: deps.config });
  if (!checked.ok) return { ok: false, reason: checked.reason, step: before.step };
  if (input.field === "inspiration_decor" || input.field === "inspiration_cake") {
    const area = input.field === "inspiration_decor" ? "decor" : "cake";
    const ids = (checked.value as { photos: { id: string }[] }).photos.map((p) => p.id);
    if (!(await ownsInspiration(deps.db, before.bookingId, area, ids))) return { ok: false, reason: "One of those pictures is missing. Please add it again.", step: before.step };
  }
  if (input.field === "estimate_decor" || input.field === "estimate_cake") {
    // Principal model: the numbers must be code's own estimate (hard rule 2), and a number the family
    // picks themselves is never above it.
    const area = input.field === "estimate_decor" ? "decor" : "cake";
    const v = checked.value as { answer: string; estimate_cents?: number; middle_cents?: number; agreed_cents?: number };
    const est = await estimateFor(deps, before.bookingId, area);
    if (v.answer === "none") {
      if (est) return { ok: false, reason: "Please tell me if that feels OK.", step: before.step };
    } else {
      if (!est || v.estimate_cents !== est.estimateCents || v.middle_cents !== est.middleCents) return { ok: false, reason: "Prices just changed. Please look again.", step: before.step };
      if (v.answer === "ok" && v.agreed_cents !== est.estimateCents) return { ok: false, reason: "Please tell me if that feels OK.", step: before.step };
      if (v.answer === "high" && v.agreed_cents! > est.estimateCents) return { ok: false, reason: `That's more than the estimate. You can keep it at the estimate.`, step: before.step };
    }
  }

  const brief: Brief = { ...before.brief, [input.field]: checked.value };
  brief.skipped = (brief.skipped ?? []).filter((f) => f !== input.field);
  // Picking a venue while still deciding makes it tentative (intake never waits on the booking).
  if (input.field === "venue_pick" && brief.venue_status !== "booked") brief.venue_status = "tentative";
  await saveBrief(deps, before.bookingId, brief, input.field as Field);
  await log("intake_step", { field: input.field });
  return { ok: true, step: (await getIntake(deps, input.sessionId)).step };
}

async function saveBrief(deps: IntakeDeps, bookingId: string, brief: Brief, changed?: Field) {
  const set: Partial<typeof bookings.$inferInsert> = { brief: brief as Record<string, unknown> };
  if (changed && MIRROR[changed]) Object.assign(set, { [MIRROR[changed]!]: brief[changed] });
  if (brief.venue_status) set.venueStatus = brief.venue_status;
  await deps.db.update(bookings).set(set).where(eq(bookings.id, bookingId));
}

/** Edit from the summary: forget one answer so its question comes back. */
export async function clearAnswer(deps: IntakeDeps, sessionId: string, field: Field) {
  const s = await getIntake(deps, sessionId);
  const brief = { ...s.brief };
  delete brief[field];
  await saveBrief(deps, s.bookingId, brief);
}

export async function markVenueOptionsShown(deps: IntakeDeps, sessionId: string) {
  const s = await getIntake(deps, sessionId);
  await saveBrief(deps, s.bookingId, { ...s.brief, venue_options_shown: true });
}

/** Keep Mia's activity idea (or null when there is none) so it doesn't change on reload. */
export async function rememberMiaActivityIdea(deps: IntakeDeps, sessionId: string, idea: { name: string; description: string } | null) {
  const s = await getIntake(deps, sessionId);
  await saveBrief(deps, s.bookingId, { ...s.brief, mia_activity_idea: idea });
}

export async function markEarlySave(deps: IntakeDeps, sessionId: string, result: "accepted" | "skipped") {
  const s = await getIntake(deps, sessionId);
  await deps.db.update(intakeSessions).set({ earlySaveDone: true }).where(eq(intakeSessions.id, sessionId));
  await logFunnel(deps.db, {
    sessionId,
    bookingId: s.bookingId,
    event: "intake_early_save",
    step: "2b",
    props: { result },
    source: "server",
    at: deps.clock.now(),
  });
}

/** The email gate: the anonymous intake now belongs to this host. */
export async function attachToHost(deps: IntakeDeps, input: { sessionId: string; hostId: string }) {
  const s = await getIntake(deps, input.sessionId);
  await deps.db.update(intakeSessions).set({ hostId: input.hostId }).where(eq(intakeSessions.id, input.sessionId));
  await deps.db.update(bookings).set({ hostId: input.hostId }).where(eq(bookings.id, s.bookingId));
  // A test run's family stays a tester on their account, so a return link or sign-in on another device
  // still reaches planning (decisions 2026-12-22).
  const [b] = await deps.db.select({ testRun: bookings.testRun }).from(bookings).where(eq(bookings.id, s.bookingId));
  if (b?.testRun) await deps.db.update(hosts).set({ testerSince: sql`coalesce(${hosts.testerSince}, ${deps.clock.now().toISOString()}::timestamptz)` }).where(eq(hosts.id, input.hostId));
}

export async function completeIntake(deps: IntakeDeps, sessionId: string) {
  const s = await getIntake(deps, sessionId);
  await deps.db
    .update(bookings)
    .set({ intakeCompletedAt: sql`coalesce(${bookings.intakeCompletedAt}, ${deps.clock.now().toISOString()}::timestamptz)` })
    .where(eq(bookings.id, s.bookingId));
  await logFunnel(deps.db, { sessionId, bookingId: s.bookingId, hostId: s.hostId ?? undefined, event: "intake_complete", props: {}, source: "server", at: deps.clock.now() });
}
