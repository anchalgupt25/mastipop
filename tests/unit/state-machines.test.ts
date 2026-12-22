// Every state diagram in docs/data-model.md: each listed move is allowed,
// every other pair of states is rejected, and guards hold.
import { describe, expect, it } from "vitest";
import { checkTransition, machines, type MachineName } from "@/state/machines";

type Edge = [from: string, to: string];

const expected: Record<MachineName, Edge[]> = {
  vendor_onboarding: [
    ["STARTED", "PROFILE_DRAFT"],
    ["PROFILE_DRAFT", "TERMS_ACCEPTED"],
    ["TERMS_ACCEPTED", "PRE_VETTED"],
    ["PRE_VETTED", "IN_REVIEW"],
    ["PRE_VETTED", "PROFILE_DRAFT"],
    ["IN_REVIEW", "APPROVED"],
    ["IN_REVIEW", "NEEDS_INFO"],
    ["IN_REVIEW", "DECLINED"],
    ["NEEDS_INFO", "IN_REVIEW"],
    ["APPROVED", "ACTIVE"],
  ],
  quote_request: [
    ["DRAFT", "SENT"],
    ["DRAFT", "CANCELLED"],
    ["SENT", "ANSWERED"],
    ["SENT", "DECLINED"],
    ["SENT", "EXPIRED"],
    ["SENT", "CANCELLED"],
    ["ANSWERED", "CONFIRMED"],
    ["ANSWERED", "DECLINED"],
    ["ANSWERED", "EXPIRED"],
    ["ANSWERED", "CANCELLED"],
    ["CONFIRMED", "RELEASED"],
    ["CONFIRMED", "CANCELLED"],
  ],
  booking: [
    ["INTAKE", "PACKAGE_SHOWN"],
    ["INTAKE", "PACKAGE_REVIEW"],
    ["PACKAGE_REVIEW", "PACKAGE_SHOWN"],
    ["PACKAGE_SHOWN", "HELD"],
    ["HELD", "APPROVED"],
    ["APPROVED", "SOURCING"],
    ["SOURCING", "CONFIRMED"],
    ["SOURCING", "NEEDS_ATTENTION"],
    ["NEEDS_ATTENTION", "SOURCING"],
    ["CONFIRMED", "BOOKED"],
    ["CONFIRMED", "EXPIRED"],
    ["PACKAGE_SHOWN", "EXPIRED"],
    ["BOOKED", "DETAILS_LOCKED"],
    ["DETAILS_LOCKED", "PARTY_DAY"],
    ["PARTY_DAY", "COMPLETED"],
    ["COMPLETED", "CLOSED"],
    ["BOOKED", "CANCELLED"],
    ["DETAILS_LOCKED", "CANCELLED"],
    ["PARTY_DAY", "CANCELLED"],
    ...["INTAKE", "PACKAGE_REVIEW", "PACKAGE_SHOWN", "HELD", "APPROVED", "SOURCING", "NEEDS_ATTENTION", "CONFIRMED", "EXPIRED"].map((from): [string, string] => [from, "CANCELLED"]),
  ],
  vendor_request: [
    ["ASKED", "HELD"],
    ["ASKED", "PHOTO_CHECK"],
    ["PHOTO_CHECK", "ASKED"],
    ["PHOTO_CHECK", "RELEASED"],
    ["ASKED", "DECLINED"],
    ["ASKED", "PRICE_LOW"],
    ["PRICE_LOW", "HELD"],
    ["PRICE_LOW", "CLOSED"],
    ["ASKED", "NO_REPLY"],
    ["HELD", "BOOKED"],
    ["HELD", "RELEASED"],
    ["BOOKED", "ARRIVED"],
    ["ARRIVED", "DONE"],
  ],
  photo_check: [
    ["AWAITING_VENDOR", "CLEAR"],
    ["AWAITING_VENDOR", "AWAITING_HOST"],
    ["AWAITING_HOST", "AGREED"],
    ["AWAITING_HOST", "AWAITING_VENDOR"],
    ["AWAITING_HOST", "FAILED"],
  ],
  profile_edit: [
    ["PENDING", "APPROVED"],
    ["PENDING", "DECLINED"],
    ["PENDING", "WITHDRAWN"],
  ],
  job: [
    ["OPEN", "SOURCING"],
    ["SOURCING", "HELD"],
    ["HELD", "BOOKED"],
    ["BOOKED", "ARRIVED"],
    ["ARRIVED", "DONE"],
    ["DONE", "PAID"],
    ["OPEN", "CANCELLED"],
    ["SOURCING", "CANCELLED"],
    ["HELD", "CANCELLED"],
    ["BOOKED", "CANCELLED"],
    ["ARRIVED", "CANCELLED"],
  ],
};

// A context that satisfies every guard, so the edge table itself is what's tested.
const permissive = {
  actor: "founder" as const,
  testRun: true,
  venueStatus: "booked" as const,
  photoCheckClear: true,
  jobOpen: true,
  beforeLastCall: true,
  hasComments: true,
  p0Missing: [] as string[],
  prevetting: "review" as const,
};

// Guards whose passing value differs by edge.
function contextFor(name: MachineName, from: string, to: string) {
  if (name === "vendor_onboarding" && from === "PRE_VETTED" && to === "PROFILE_DRAFT") return { ...permissive, prevetting: "not_yet" as const };
  return permissive;
}

for (const name of Object.keys(expected) as MachineName[]) {
  describe(`${name} machine`, () => {
    const m = machines[name];
    const allowed = new Set(expected[name].map(([a, b]) => `${a}>${b}`));

    it("lists exactly the states in the diagram", () => {
      const fromDiagram = new Set(expected[name].flat());
      expect(new Set(m.states)).toEqual(fromDiagram);
    });

    it("allows every listed move and rejects every other pair", () => {
      for (const from of m.states) {
        for (const to of m.states) {
          const result = checkTransition(name, from, to, { ...contextFor(name, from, to), actor: actorFor(name, from, to) });
          expect(result.ok, `${name}: ${from} → ${to}`).toBe(allowed.has(`${from}>${to}`));
        }
      }
    });

    it("rejects unknown states", () => {
      expect(checkTransition(name, "NOPE", m.states[0], permissive).ok).toBe(false);
    });
  });
}

// Some moves belong to one kind of actor; pick a valid one for the table test.
function actorFor(name: MachineName, from: string, to: string) {
  if (name === "booking" && ["CONFIRMED>BOOKED", "PACKAGE_SHOWN>HELD"].includes(`${from}>${to}`)) return "host" as const;
  if (name === "vendor_request" && to === "HELD") return "vendor" as const;
  if (name === "photo_check" && from === "AWAITING_VENDOR") return "vendor" as const;
  if (name === "photo_check" && to === "AGREED") return "host" as const;
  return "founder" as const;
}

describe("guards and who may act", () => {
  it("the founder can cancel a test run at any stage before booking, never a real family's (decisions 2026-12-22)", () => {
    for (const from of ["INTAKE", "PACKAGE_REVIEW", "PACKAGE_SHOWN", "HELD", "SOURCING", "CONFIRMED"]) {
      expect(checkTransition("booking", from, "CANCELLED", { actor: "founder", testRun: true }).ok).toBe(true);
      expect(checkTransition("booking", from, "CANCELLED", { actor: "founder", testRun: false })).toEqual({ ok: false, reason: "not_a_test_run" });
      expect(checkTransition("booking", from, "CANCELLED", { actor: "founder" }).ok).toBe(false);
      for (const actor of ["host", "system", "mia"] as const) expect(checkTransition("booking", from, "CANCELLED", { actor, testRun: true }).ok).toBe(false);
    }
  });

  it("Mia can never approve a vendor (only the founder can)", () => {
    expect(checkTransition("vendor_onboarding", "IN_REVIEW", "APPROVED", { actor: "mia" }).ok).toBe(false);
    expect(checkTransition("vendor_onboarding", "IN_REVIEW", "APPROVED", { actor: "system" }).ok).toBe(false);
    expect(checkTransition("vendor_onboarding", "IN_REVIEW", "APPROVED", { actor: "founder" }).ok).toBe(true);
  });

  it("only the founder approves or declines a pro's profile change; the pro may take it back (decisions 2026-12-14)", () => {
    for (const actor of ["mia", "system", "vendor", "host"] as const) {
      expect(checkTransition("profile_edit", "PENDING", "APPROVED", { actor }).ok).toBe(false);
      expect(checkTransition("profile_edit", "PENDING", "DECLINED", { actor }).ok).toBe(false);
    }
    expect(checkTransition("profile_edit", "PENDING", "APPROVED", { actor: "founder" }).ok).toBe(true);
    expect(checkTransition("profile_edit", "PENDING", "WITHDRAWN", { actor: "vendor" }).ok).toBe(true);
    expect(checkTransition("profile_edit", "PENDING", "WITHDRAWN", { actor: "mia" }).ok).toBe(false);
    expect(checkTransition("profile_edit", "APPROVED", "PENDING", { actor: "founder" }).ok).toBe(false);
  });

  it("only the founder sends a reviewed package to the parent (decisions 2026-12-10)", () => {
    for (const actor of ["mia", "system", "host"] as const) expect(checkTransition("booking", "PACKAGE_REVIEW", "PACKAGE_SHOWN", { actor }).ok).toBe(false);
    expect(checkTransition("booking", "PACKAGE_REVIEW", "PACKAGE_SHOWN", { actor: "founder" }).ok).toBe(true);
    expect(checkTransition("booking", "PACKAGE_REVIEW", "HELD", { actor: "host" }).ok).toBe(false);
  });

  it("only the founder approves a held package", () => {
    expect(checkTransition("booking", "HELD", "APPROVED", { actor: "mia" }).ok).toBe(false);
    expect(checkTransition("booking", "HELD", "APPROVED", { actor: "founder" }).ok).toBe(true);
  });

  it("Book needs a booked venue (tentative isn't enough)", () => {
    const r = checkTransition("booking", "CONFIRMED", "BOOKED", { actor: "host", venueStatus: "tentative" });
    expect(r).toEqual({ ok: false, reason: "venue_not_booked" });
    expect(checkTransition("booking", "CONFIRMED", "BOOKED", { actor: "host", venueStatus: "booked" }).ok).toBe(true);
  });

  it("Hold my date works with a tentative venue", () => {
    expect(checkTransition("booking", "PACKAGE_SHOWN", "HELD", { actor: "host", venueStatus: "tentative" }).ok).toBe(true);
  });

  it("Mia can never book, hold or accept (commitments by tap)", () => {
    expect(checkTransition("booking", "CONFIRMED", "BOOKED", { actor: "mia", venueStatus: "booked" }).ok).toBe(false);
    expect(checkTransition("booking", "PACKAGE_SHOWN", "HELD", { actor: "mia" }).ok).toBe(false);
    expect(checkTransition("vendor_request", "ASKED", "HELD", { actor: "mia", photoCheckClear: true }).ok).toBe(false);
  });

  it("a host or the founder can cancel a booking; a vendor can't", () => {
    expect(checkTransition("booking", "BOOKED", "CANCELLED", { actor: "host" }).ok).toBe(true);
    expect(checkTransition("booking", "BOOKED", "CANCELLED", { actor: "vendor" }).ok).toBe(false);
  });

  it("Accept is blocked until the photo check is clear or agreed", () => {
    expect(checkTransition("vendor_request", "ASKED", "HELD", { actor: "vendor", photoCheckClear: false })).toEqual({
      ok: false,
      reason: "photo_check_not_clear",
    });
  });

  it("a late accept after Price too low needs the job still open and before last call", () => {
    const ctx = { actor: "vendor" as const, jobOpen: true, beforeLastCall: true };
    expect(checkTransition("vendor_request", "PRICE_LOW", "HELD", ctx).ok).toBe(true);
    expect(checkTransition("vendor_request", "PRICE_LOW", "HELD", { ...ctx, jobOpen: false })).toEqual({
      ok: false,
      reason: "job_filled",
    });
    expect(checkTransition("vendor_request", "PRICE_LOW", "HELD", { ...ctx, beforeLastCall: false })).toEqual({
      ok: false,
      reason: "last_call_passed",
    });
  });

  it("'with changes' or 'not this' needs the vendor's comments", () => {
    expect(checkTransition("photo_check", "AWAITING_VENDOR", "AWAITING_HOST", { actor: "vendor", hasComments: false })).toEqual({
      ok: false,
      reason: "comments_required",
    });
  });

  it("only the founder cancels a job", () => {
    expect(checkTransition("job", "HELD", "CANCELLED", { actor: "host" }).ok).toBe(false);
    expect(checkTransition("job", "HELD", "CANCELLED", { actor: "founder" }).ok).toBe(true);
  });

  it("photo checks for picked photos tagged to the vendor may start CLEAR", () => {
    expect(machines.photo_check.initial).toEqual(["AWAITING_VENDOR", "CLEAR"]);
  });
});

describe("quote requests (flow 10)", () => {
  it("only the pro (or the founder) answers or declines; only the system or founder expires or cancels", () => {
    expect(checkTransition("quote_request", "SENT", "ANSWERED", { actor: "vendor" }).ok).toBe(true);
    expect(checkTransition("quote_request", "SENT", "ANSWERED", { actor: "mia" })).toEqual({ ok: false, reason: "actor_not_allowed:mia" });
    expect(checkTransition("quote_request", "SENT", "EXPIRED", { actor: "vendor" }).ok).toBe(false);
    expect(checkTransition("quote_request", "ANSWERED", "SENT", { actor: "founder" }).ok).toBe(false);
  });
  it("fixed-price ask: the pro confirms by tap; code may close large changes; only the system releases", () => {
    expect(checkTransition("quote_request", "ANSWERED", "CONFIRMED", { actor: "vendor" }).ok).toBe(true);
    expect(checkTransition("quote_request", "ANSWERED", "CONFIRMED", { actor: "system" }).ok).toBe(false);
    expect(checkTransition("quote_request", "ANSWERED", "CONFIRMED", { actor: "mia" }).ok).toBe(false);
    expect(checkTransition("quote_request", "ANSWERED", "DECLINED", { actor: "system" }).ok).toBe(true);
    expect(checkTransition("quote_request", "CONFIRMED", "RELEASED", { actor: "system" }).ok).toBe(true);
    expect(checkTransition("quote_request", "CONFIRMED", "RELEASED", { actor: "vendor" }).ok).toBe(false);
  });
  it("founder approves the asks (decisions 2026-12-21): only the founder or the system sends or removes a planned ask; a pro can't answer one", () => {
    expect(machines.quote_request.initial).toEqual(["SENT", "DRAFT"]);
    expect(checkTransition("quote_request", "DRAFT", "SENT", { actor: "founder" }).ok).toBe(true);
    expect(checkTransition("quote_request", "DRAFT", "SENT", { actor: "system" }).ok).toBe(true);
    expect(checkTransition("quote_request", "DRAFT", "SENT", { actor: "mia" }).ok).toBe(false);
    expect(checkTransition("quote_request", "DRAFT", "CANCELLED", { actor: "founder" }).ok).toBe(true);
    expect(checkTransition("quote_request", "DRAFT", "ANSWERED", { actor: "vendor" }).ok).toBe(false);
    expect(checkTransition("quote_request", "DRAFT", "DECLINED", { actor: "vendor" }).ok).toBe(false);
  });
});
