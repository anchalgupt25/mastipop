// Cancelling a test run (decisions 2026-12-22). The founder can end one at any stage: every ask still
// open is cancelled, every job is cancelled, the booking moves to CANCELLED, and each pro who was told
// about the job hears that the test is over. Only bookings marked test_run; a real family's booking is
// never touched here (the state machine refuses it too).
import { eq } from "drizzle-orm";
import type { Senders } from "@/adapters";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, jobs, quoteRequests } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { transition } from "@/state/transition";
import type { Clock } from "@/time";
import { loadProfile } from "@/vendor/load";
import { alertPro, greeting, whenWords } from "./quotes";

export type TestRunDeps = { db: Database; clock: Clock; config: Config; send: Senders };

/** Asks a pro has seen (a DRAFT was never sent, so that pro hears nothing). */
const ASK_OPEN = ["DRAFT", "SENT", "ANSWERED", "CONFIRMED"];
const ASK_SEEN = ["SENT", "ANSWERED", "CONFIRMED"];
const JOB_OPEN = ["OPEN", "SOURCING", "HELD", "BOOKED", "ARRIVED"];
const DONE_STATES = ["CANCELLED", "COMPLETED", "CLOSED"];

export async function cancelTestRun(deps: TestRunDeps, bookingId: string, actorEmail: string): Promise<{ ok: true; told: number } | { ok: false; reason: string }> {
  const [b] = await deps.db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return { ok: false, reason: "No such booking." };
  if (!b.testRun) return { ok: false, reason: "Only test runs can be cancelled here." };
  if (DONE_STATES.includes(b.state)) return { ok: false, reason: "This test run is already finished." };

  const asks = await deps.db.select().from(quoteRequests).where(eq(quoteRequests.bookingId, bookingId));
  const js = await deps.db.select().from(jobs).where(eq(jobs.bookingId, bookingId));
  const reason = `test run cancelled by ${actorEmail}`;
  await deps.db.transaction(async (t) => {
    for (const r of asks.filter((x) => ASK_OPEN.includes(x.state))) {
      await transition(t, { entity: "quote_request", id: r.id, to: "CANCELLED", actor: "founder", expectedVersion: r.version, reason });
    }
    for (const j of js.filter((x) => JOB_OPEN.includes(x.state))) {
      await transition(t, { entity: "job", id: j.id, to: "CANCELLED", actor: "founder", expectedVersion: j.version, reason });
    }
    await transition(t, { entity: "booking", id: b.id, to: "CANCELLED", actor: "founder", expectedVersion: b.version, reason });
  });

  // One message per pro who knew about it, whether from an ask or a job.
  const told = new Map<string, string>();
  for (const r of asks) if (ASK_SEEN.includes(r.state)) told.set(r.vendorId, r.area);
  for (const j of js) if (j.vendorId && JOB_OPEN.includes(j.state) && j.state !== "OPEN") told.set(j.vendorId, j.category);
  const when = whenWords(b.brief as Brief, b.timeOfDay);
  for (const [vendorId, area] of told) {
    const p = await loadProfile(deps.db, vendorId);
    const body = `${greeting(p.contactName, true)} The test ${area} job${when} is now cancelled, so there's nothing to do. Thank you for helping us test.`;
    const email = p.email ?? p.contactEmail;
    if (email) await deps.send.email({ to: email, template: "test_run_cancelled", subject: `Test run: the ${area} job is cancelled`, body });
    await alertPro(deps, p, "test_run_cancelled", body);
  }
  return { ok: true, told: told.size };
}

