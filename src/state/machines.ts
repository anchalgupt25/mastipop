// Allowed transitions, copied from the state diagrams in docs/data-model.md.
// Anything not listed is rejected. Guards add the conditions written on the arrows.

export type Actor = "system" | "host" | "vendor" | "founder" | "mia" | "guest";

export interface TransitionContext {
  actor: Actor;
  venueStatus?: "booked" | "tentative" | "pending";
  photoCheckClear?: boolean;
  jobOpen?: boolean;
  beforeLastCall?: boolean;
  hasComments?: boolean;
  /** Vendor P0 items still missing before "I agree" (read from the vendor's rows). */
  p0Missing?: string[];
  /** The latest pre-vetting result (read from prevetting_reports). */
  prevetting?: "pass" | "review" | "not_yet";
  /** The booking is a test run (read from bookings.test_run). */
  testRun?: boolean;
}

type Guard = (ctx: TransitionContext) => string | null; // returns a reason when blocked

interface Edge {
  from: string;
  to: string;
  /** Who may make this move. Omitted = any actor except where a guard says otherwise. */
  actors?: Actor[];
  guard?: Guard;
}

interface Machine {
  states: string[];
  initial: string[];
  edges: Edge[];
}

const FOUNDER: Actor[] = ["founder"];
const HOST_TAP: Actor[] = ["host", "founder"];
const VENDOR_TAP: Actor[] = ["vendor", "founder"];

function define(initial: string[], edges: Edge[]): Machine {
  const states = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
  return { states, initial, edges };
}

export const machines = {
  vendor_onboarding: define(
    ["STARTED"],
    [
      { from: "STARTED", to: "PROFILE_DRAFT" },
      {
        from: "PROFILE_DRAFT",
        to: "TERMS_ACCEPTED",
        actors: VENDOR_TAP,
        guard: (c) => (c.p0Missing === undefined ? "p0_unknown" : c.p0Missing.length ? `p0_incomplete:${c.p0Missing[0]}` : null),
      },
      { from: "TERMS_ACCEPTED", to: "PRE_VETTED", actors: ["mia", "system", "founder"] },
      {
        from: "PRE_VETTED",
        to: "IN_REVIEW",
        guard: (c) => (c.prevetting === "pass" || c.prevetting === "review" ? null : "prevetting_not_passed"),
      },
      { from: "PRE_VETTED", to: "PROFILE_DRAFT", guard: (c) => (c.prevetting === "not_yet" ? null : "prevetting_passed") },
      { from: "IN_REVIEW", to: "APPROVED", actors: FOUNDER },
      { from: "IN_REVIEW", to: "NEEDS_INFO", actors: FOUNDER },
      { from: "IN_REVIEW", to: "DECLINED", actors: FOUNDER },
      { from: "NEEDS_INFO", to: "IN_REVIEW" },
      { from: "APPROVED", to: "ACTIVE" },
    ],
  ),

  booking: define(
    ["INTAKE"],
    [
      { from: "INTAKE", to: "PACKAGE_SHOWN", actors: HOST_TAP },
      // Founder review (decisions 2026-12-10): Mia's first pick waits for the founder before the parent sees it.
      { from: "INTAKE", to: "PACKAGE_REVIEW", actors: ["host", "system", "founder"] },
      { from: "PACKAGE_REVIEW", to: "PACKAGE_SHOWN", actors: FOUNDER },
      { from: "PACKAGE_SHOWN", to: "HELD", actors: HOST_TAP },
      { from: "HELD", to: "APPROVED", actors: FOUNDER },
      { from: "APPROVED", to: "SOURCING", actors: ["system", "founder"] },
      { from: "SOURCING", to: "CONFIRMED", actors: ["system", "founder"] },
      { from: "SOURCING", to: "NEEDS_ATTENTION", actors: ["system", "founder"] },
      { from: "NEEDS_ATTENTION", to: "SOURCING", actors: FOUNDER },
      {
        from: "CONFIRMED",
        to: "BOOKED",
        actors: HOST_TAP,
        guard: (c) => (c.venueStatus === "booked" ? null : "venue_not_booked"),
      },
      { from: "CONFIRMED", to: "EXPIRED", actors: ["system", "founder"] },
      { from: "PACKAGE_SHOWN", to: "EXPIRED", actors: ["system", "founder"] },
      { from: "BOOKED", to: "DETAILS_LOCKED", actors: ["system", "founder"] },
      { from: "DETAILS_LOCKED", to: "PARTY_DAY", actors: ["system", "founder"] },
      { from: "PARTY_DAY", to: "COMPLETED", actors: ["system", "founder"] },
      { from: "COMPLETED", to: "CLOSED", actors: ["system", "founder"] },
      { from: "BOOKED", to: "CANCELLED", actors: HOST_TAP },
      { from: "DETAILS_LOCKED", to: "CANCELLED", actors: HOST_TAP },
      { from: "PARTY_DAY", to: "CANCELLED", actors: HOST_TAP },
      // Test runs (decisions 2026-12-22): the founder can cancel one at any stage before booking too.
      ...["INTAKE", "PACKAGE_REVIEW", "PACKAGE_SHOWN", "HELD", "APPROVED", "SOURCING", "NEEDS_ATTENTION", "CONFIRMED", "EXPIRED"].map((from) => ({
        from,
        to: "CANCELLED",
        actors: FOUNDER,
        guard: (c: TransitionContext) => (c.testRun ? null : "not_a_test_run"),
      })),
    ],
  ),

  vendor_request: define(
    ["ASKED"],
    [
      {
        from: "ASKED",
        to: "HELD",
        actors: VENDOR_TAP,
        guard: (c) => (c.photoCheckClear ? null : "photo_check_not_clear"),
      },
      { from: "ASKED", to: "PHOTO_CHECK", actors: VENDOR_TAP },
      { from: "PHOTO_CHECK", to: "ASKED", actors: ["system", "founder"] },
      { from: "PHOTO_CHECK", to: "RELEASED", actors: ["system", "founder"] },
      { from: "ASKED", to: "DECLINED", actors: VENDOR_TAP },
      { from: "ASKED", to: "PRICE_LOW", actors: VENDOR_TAP },
      {
        from: "PRICE_LOW",
        to: "HELD",
        actors: VENDOR_TAP,
        guard: (c) => (!c.jobOpen ? "job_filled" : !c.beforeLastCall ? "last_call_passed" : null),
      },
      { from: "PRICE_LOW", to: "CLOSED", actors: ["system", "founder"] },
      { from: "ASKED", to: "NO_REPLY", actors: ["system", "founder"] },
      { from: "HELD", to: "BOOKED", actors: ["system", "founder"] },
      { from: "HELD", to: "RELEASED", actors: ["system", "founder"] },
      { from: "BOOKED", to: "ARRIVED", actors: VENDOR_TAP },
      { from: "ARRIVED", to: "DONE", actors: ["vendor", "system", "founder"] },
    ],
  ),

  photo_check: define(
    ["AWAITING_VENDOR", "CLEAR"],
    [
      { from: "AWAITING_VENDOR", to: "CLEAR", actors: VENDOR_TAP },
      {
        from: "AWAITING_VENDOR",
        to: "AWAITING_HOST",
        actors: VENDOR_TAP,
        guard: (c) => (c.hasComments ? null : "comments_required"),
      },
      { from: "AWAITING_HOST", to: "AGREED", actors: HOST_TAP },
      { from: "AWAITING_HOST", to: "AWAITING_VENDOR", actors: HOST_TAP },
      { from: "AWAITING_HOST", to: "FAILED", actors: ["host", "system", "founder"] },
    ],
  ),

  // Flow 10: a pro quoting on a family's pictures before the package. Answering is a tap.
  quote_request: define(
    ["SENT", "DRAFT"],
    [
      // Founder approves the asks (decisions 2026-12-21): planned asks wait as DRAFT until the founder
      // sends them, or Mia does after quotes.founder_auto_send_hours; the founder can remove one.
      { from: "DRAFT", to: "SENT", actors: ["founder", "system"] },
      { from: "DRAFT", to: "CANCELLED", actors: ["founder", "system"] },
      { from: "SENT", to: "ANSWERED", actors: VENDOR_TAP },
      { from: "SENT", to: "DECLINED", actors: VENDOR_TAP },
      { from: "SENT", to: "EXPIRED", actors: ["system", "founder"] },
      { from: "SENT", to: "CANCELLED", actors: ["system", "founder"] },
      // Fixed-price ask (decisions 2026-12-20): answers count only once the pro taps "Yes, it all works".
      { from: "ANSWERED", to: "CONFIRMED", actors: VENDOR_TAP },
      // "No, it doesn't work" (pro), or only large changes (code).
      { from: "ANSWERED", to: "DECLINED", actors: [...VENDOR_TAP, "system"] },
      { from: "ANSWERED", to: "EXPIRED", actors: ["system", "founder"] },
      { from: "ANSWERED", to: "CANCELLED", actors: ["system", "founder"] },
      // Not held with this pro within quotes.pro_hold_hours: they're told they're free.
      { from: "CONFIRMED", to: "RELEASED", actors: ["system", "founder"] },
      { from: "CONFIRMED", to: "CANCELLED", actors: ["system", "founder"] },
    ],
  ),

  // A pro's change to their approved profile (flow 05 "My profile"): the founder approves or declines it;
  // the pro may take it back while it waits. A newer change replaces a waiting one in place.
  profile_edit: define(
    ["PENDING"],
    [
      { from: "PENDING", to: "APPROVED", actors: FOUNDER },
      { from: "PENDING", to: "DECLINED", actors: FOUNDER },
      { from: "PENDING", to: "WITHDRAWN", actors: VENDOR_TAP },
    ],
  ),

  job: define(
    ["OPEN"],
    [
      { from: "OPEN", to: "SOURCING", actors: ["system", "founder"] },
      { from: "SOURCING", to: "HELD", actors: ["system", "founder"] },
      { from: "HELD", to: "BOOKED", actors: ["system", "founder"] },
      { from: "BOOKED", to: "ARRIVED", actors: ["system", "vendor", "founder"] },
      { from: "ARRIVED", to: "DONE", actors: ["system", "vendor", "founder"] },
      { from: "DONE", to: "PAID", actors: ["system", "founder"] },
      ...["OPEN", "SOURCING", "HELD", "BOOKED", "ARRIVED"].map((from) => ({ from, to: "CANCELLED", actors: FOUNDER })),
    ],
  ),
} satisfies Record<string, Machine>;

export type MachineName = keyof typeof machines;

export type CheckResult = { ok: true } | { ok: false; reason: string };

export function checkTransition(name: MachineName, from: string, to: string, ctx: TransitionContext): CheckResult {
  const m: Machine = machines[name];
  if (!m.states.includes(from)) return { ok: false, reason: `unknown_state:${from}` };
  if (!m.states.includes(to)) return { ok: false, reason: `unknown_state:${to}` };
  const edge = m.edges.find((e) => e.from === from && e.to === to);
  if (!edge) return { ok: false, reason: "not_allowed" };
  if (edge.actors && !edge.actors.includes(ctx.actor)) return { ok: false, reason: `actor_not_allowed:${ctx.actor}` };
  const blocked = edge.guard?.(ctx);
  return blocked ? { ok: false, reason: blocked } : { ok: true };
}
