// The one door for state changes (CLAUDE.md hard rule 4).
// Checks the move, writes the new state and its log row in one transaction,
// and rejects a stale version.
import { and, desc, eq, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Database } from "@/db";
import { config } from "@/config";
import { bookings, jobs, photoChecks, prevettingReports, quoteRequests, transitions, vendorProfileEdits, vendorRequests, vendors } from "@/db/schema";
import { loadProfile } from "@/vendor/load";
import { missingBeforeTerms } from "@/vendor/p0";
import { checkTransition, type Actor, type MachineName, type TransitionContext } from "./machines";

export class InvalidTransitionError extends Error {
  constructor(entity: string, from: string, to: string, reason: string) {
    super(`${entity}: ${from} → ${to} not allowed (${reason})`);
    this.name = "InvalidTransitionError";
  }
}

export class StaleVersionError extends Error {
  constructor(entity: string, expected: number, actual: number) {
    super(`${entity}: stale version (expected ${expected}, now ${actual}); reload and try again`);
    this.name = "StaleVersionError";
  }
}

const entities = {
  booking: { table: bookings, state: bookings.state, version: bookings.version, id: bookings.id, machine: "booking" },
  vendor: { table: vendors, state: vendors.onboardingState, version: vendors.version, id: vendors.id, machine: "vendor_onboarding" },
  job: { table: jobs, state: jobs.state, version: jobs.version, id: jobs.id, machine: "job" },
  vendor_request: { table: vendorRequests, state: vendorRequests.state, version: vendorRequests.version, id: vendorRequests.id, machine: "vendor_request" },
  photo_check: { table: photoChecks, state: photoChecks.state, version: photoChecks.version, id: photoChecks.id, machine: "photo_check" },
  quote_request: { table: quoteRequests, state: quoteRequests.state, version: quoteRequests.version, id: quoteRequests.id, machine: "quote_request" },
  profile_edit: { table: vendorProfileEdits, state: vendorProfileEdits.state, version: vendorProfileEdits.version, id: vendorProfileEdits.id, machine: "profile_edit" },
} satisfies Record<string, { table: PgTable; state: PgColumn; version: PgColumn; id: PgColumn; machine: MachineName }>;

export type Entity = keyof typeof entities;

export interface TransitionRequest {
  entity: Entity;
  id: string;
  to: string;
  actor: Actor;
  expectedVersion: number;
  reason?: string;
  payload?: Record<string, unknown>;
  /** Facts the orchestrator worked out (job still open, before last call, comments given). Row facts are read here. */
  context?: Omit<TransitionContext, "actor" | "venueStatus" | "photoCheckClear" | "p0Missing" | "prevetting" | "testRun">;
  /** Other columns of the same row to write in the same transaction (e.g. terms_accepted_at with I agree). */
  set?: Record<string, unknown>;
  /** Founder override: skips the transition table. Needs a reason; both are logged. */
  force?: boolean;
}

export async function transition(db: Database, req: TransitionRequest) {
  const e = entities[req.entity];
  if (req.force) {
    if (req.actor !== "founder") throw new Error("only the founder can force a transition");
    if (!req.reason?.trim()) throw new Error("a forced transition needs a reason");
  }

  return db.transaction(async (tx) => {
    // Lock the row so concurrent requests queue behind this one.
    const rows = await tx
      .select({ state: e.state, version: e.version })
      .from(e.table)
      .where(eq(e.id, req.id))
      .for("update");
    if (rows.length === 0) throw new Error(`${req.entity} ${req.id} not found`);
    const { state: from, version } = rows[0] as { state: string; version: number };

    if (version !== req.expectedVersion) throw new StaleVersionError(req.entity, req.expectedVersion, version);

    if (!req.force) {
      const ctx: TransitionContext = { ...req.context, actor: req.actor, ...(await rowFacts(tx, req)) };
      const check = checkTransition(e.machine, from, req.to, ctx);
      if (!check.ok) throw new InvalidTransitionError(req.entity, from, req.to, check.reason);
    }

    await tx
      .update(e.table)
      .set({ ...(req.set ?? {}), [stateKey(req.entity)]: req.to, version: version + 1 })
      .where(and(eq(e.id, req.id), eq(e.version, version)));

    await tx.insert(transitions).values({
      entity: req.entity,
      entityId: req.id,
      fromState: from,
      toState: req.to,
      actor: req.actor,
      reason: req.reason,
      forced: req.force ?? false,
      payload: req.payload === undefined ? null : JSON.parse(JSON.stringify(req.payload)),
    });

    return { from, to: req.to, version: version + 1 };
  });
}

function stateKey(entity: Entity): string {
  return entity === "vendor" ? "onboardingState" : "state";
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Guard facts read from the database, so callers can't claim them. */
async function rowFacts(tx: Tx, req: TransitionRequest): Promise<Partial<TransitionContext>> {
  if (req.entity === "booking") {
    const [b] = await tx.select({ venueStatus: bookings.venueStatus, testRun: bookings.testRun }).from(bookings).where(eq(bookings.id, req.id));
    return { venueStatus: b.venueStatus, testRun: b.testRun };
  }
  if (req.entity === "vendor_request") {
    const [r] = await tx
      .select({ jobId: vendorRequests.jobId, vendorId: vendorRequests.vendorId })
      .from(vendorRequests)
      .where(eq(vendorRequests.id, req.id));
    const [{ blocking }] = await tx
      .select({ blocking: sql<number>`count(*)::int` })
      .from(photoChecks)
      .where(
        and(
          eq(photoChecks.jobId, r.jobId),
          eq(photoChecks.vendorId, r.vendorId),
          sql`${photoChecks.state} not in ('CLEAR', 'AGREED')`,
        ),
      );
    return { photoCheckClear: blocking === 0 };
  }
  if (req.entity === "vendor") {
    const [report] = await tx
      .select({ overall: prevettingReports.overall })
      .from(prevettingReports)
      .where(eq(prevettingReports.vendorId, req.id))
      .orderBy(desc(prevettingReports.createdAt))
      .limit(1);
    if (req.to === "TERMS_ACCEPTED") return { p0Missing: missingBeforeTerms(await loadProfile(tx, req.id), config), prevetting: report?.overall };
    return { prevetting: report?.overall };
  }
  return {};
}

