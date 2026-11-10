// Hard rule 4: one door for state changes. transition() checks the rule,
// writes the new state and a log row in one transaction, and rejects stale versions.
import { afterAll, describe, expect, it } from "vitest";
import { sql as dsql } from "drizzle-orm";
import { bookings, transitions, vendors } from "@/db/schema";
import { InvalidTransitionError, StaleVersionError, transition } from "@/state/transition";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

async function newBooking(venueStatus: "booked" | "tentative" | "pending" = "pending") {
  const [b] = await db.insert(bookings).values({ venueStatus }).returning();
  return b;
}

async function logFor(entityId: string) {
  return db.select().from(transitions).where(dsql`${transitions.entityId} = ${entityId}`).orderBy(transitions.at);
}

describe("transition()", () => {
  it("writes the new state, bumps the version and logs the move", async () => {
    const b = await newBooking();
    const r = await transition(db, {
      entity: "booking",
      id: b.id,
      to: "PACKAGE_SHOWN",
      actor: "host",
      expectedVersion: b.version,
      reason: "host confirmed summary",
    });
    expect(r).toEqual({ from: "INTAKE", to: "PACKAGE_SHOWN", version: b.version + 1 });
    const [after] = await db.select().from(bookings).where(dsql`${bookings.id} = ${b.id}`);
    expect(after.state).toBe("PACKAGE_SHOWN");
    const log = await logFor(b.id);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ entity: "booking", fromState: "INTAKE", toState: "PACKAGE_SHOWN", actor: "host", reason: "host confirmed summary" });
  });

  it("rejects a move the diagram doesn't allow, and changes nothing", async () => {
    const b = await newBooking();
    await expect(
      transition(db, { entity: "booking", id: b.id, to: "BOOKED", actor: "host", expectedVersion: b.version }),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
    expect(await logFor(b.id)).toHaveLength(0);
  });

  it("reads guard context from the row: Book needs a booked venue", async () => {
    const b = await newBooking("tentative");
    await db.update(bookings).set({ state: "CONFIRMED" }).where(dsql`${bookings.id} = ${b.id}`);
    await expect(
      transition(db, { entity: "booking", id: b.id, to: "BOOKED", actor: "host", expectedVersion: b.version }),
    ).rejects.toThrow(/venue_not_booked/);
  });

  it("rejects a stale version", async () => {
    const b = await newBooking();
    await transition(db, { entity: "booking", id: b.id, to: "PACKAGE_SHOWN", actor: "host", expectedVersion: b.version });
    await expect(
      transition(db, { entity: "booking", id: b.id, to: "HELD", actor: "host", expectedVersion: b.version }),
    ).rejects.toBeInstanceOf(StaleVersionError);
  });

  it("when two people act at once, exactly one wins", async () => {
    const b = await newBooking();
    const attempt = () =>
      transition(db, { entity: "booking", id: b.id, to: "PACKAGE_SHOWN", actor: "host", expectedVersion: b.version });
    const results = await Promise.allSettled([attempt(), attempt(), attempt()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await logFor(b.id)).toHaveLength(1);
  });

  it("if the log row can't be written, the state change is undone too", async () => {
    const b = await newBooking();
    await expect(
      transition(db, {
        entity: "booking",
        id: b.id,
        to: "PACKAGE_SHOWN",
        actor: "host",
        expectedVersion: b.version,
        payload: { bad: BigInt(1) } as never, // can't be stored as JSON
      }),
    ).rejects.toThrow();
    const [after] = await db.select().from(bookings).where(dsql`${bookings.id} = ${b.id}`);
    expect(after.state).toBe("INTAKE");
    expect(after.version).toBe(b.version);
    expect(await logFor(b.id)).toHaveLength(0);
  });

  it("Mia can't approve a vendor, even through transition()", async () => {
    const [v] = await db.insert(vendors).values({ displayName: "Test V.", onboardingState: "IN_REVIEW" }).returning();
    await expect(
      transition(db, { entity: "vendor", id: v.id, to: "APPROVED", actor: "mia", expectedVersion: v.version }),
    ).rejects.toThrow(/actor_not_allowed/);
  });

  it("a founder override can skip the table only with force and a reason, and both are logged", async () => {
    const b = await newBooking();
    await expect(
      transition(db, { entity: "booking", id: b.id, to: "BOOKED", actor: "founder", expectedVersion: b.version, force: true }),
    ).rejects.toThrow(/reason/);
    const r = await transition(db, {
      entity: "booking",
      id: b.id,
      to: "CONFIRMED",
      actor: "founder",
      expectedVersion: b.version,
      force: true,
      reason: "fixing a test booking",
    });
    expect(r.to).toBe("CONFIRMED");
    const [log] = await logFor(b.id);
    expect(log).toMatchObject({ forced: true, reason: "fixing a test booking", actor: "founder" });
  });

  it("only the founder can force", async () => {
    const b = await newBooking();
    await expect(
      transition(db, { entity: "booking", id: b.id, to: "BOOKED", actor: "host", expectedVersion: b.version, force: true, reason: "x" }),
    ).rejects.toThrow(/founder/);
  });

  it("rejects a missing row", async () => {
    await expect(
      transition(db, { entity: "booking", id: "00000000-0000-0000-0000-000000000000", to: "HELD", actor: "host", expectedVersion: 0 }),
    ).rejects.toThrow(/not found/);
  });
});
