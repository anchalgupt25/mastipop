// Saving a waitlist entry: one row per email, same thank-you on repeat, one confirmation email.
import { afterAll, describe, expect, it } from "vitest";
import { sql as dsql } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { waitlist } from "@/db/schema";
import { saveWaitlistEntry } from "@/waitlist/save";
import type { WaitlistEntry } from "@/waitlist/schema";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const unique = () => `p${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;

function host(email: string): WaitlistEntry {
  return { kind: "host", name: "Priya", email, city: "Fremont", consentMarketing: true, source: "qr", utm: { src: "talk-ghc" } };
}

async function rowsFor(email: string) {
  return db.select().from(waitlist).where(dsql`lower(${waitlist.email}) = ${email.toLowerCase()}`);
}

describe("saveWaitlistEntry", () => {
  it("saves the entry with its source and tags, and sends one confirmation email", async () => {
    const outbox = new MemoryOutbox();
    const email = unique();
    expect(await saveWaitlistEntry(db, createSenders({ mode: "log", outbox }), host(email))).toBe("joined");
    const rows = await rowsFor(email);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "host", city: "Fremont", source: "qr", consentMarketing: true, utm: { src: "talk-ghc" } });
    expect(outbox.items).toEqual([expect.objectContaining({ channel: "email", template: "waitlist_host", to: email, mode: "log" })]);
  });

  it("a repeat email (any capitals) adds no row and sends no second email", async () => {
    const outbox = new MemoryOutbox();
    const send = createSenders({ mode: "log", outbox });
    const email = unique();
    await saveWaitlistEntry(db, send, host(email));
    expect(await saveWaitlistEntry(db, send, host(email.toUpperCase()))).toBe("already");
    expect(await rowsFor(email)).toHaveLength(1);
    expect(outbox.items).toHaveLength(1);
  });

  it("the same email can be on both lists (parent and vendor)", async () => {
    const send = createSenders({ mode: "log", outbox: new MemoryOutbox() });
    const email = unique();
    await saveWaitlistEntry(db, send, host(email));
    const vendor: WaitlistEntry = { kind: "vendor", name: "Priya", email, phone: "+15550100", categories: ["Rentals"], source: "direct", utm: {} };
    expect(await saveWaitlistEntry(db, send, vendor)).toBe("joined");
    expect(await rowsFor(email)).toHaveLength(2);
  });

  it("if the confirmation email fails, the sign-up is still saved and counts as joined", async () => {
    const email = unique();
    const failing = { ...createSenders({ mode: "log", outbox: new MemoryOutbox() }), email: async () => { throw new Error("Resend rejected the email (403)"); } };
    const errors: unknown[] = [];
    expect(await saveWaitlistEntry(db, failing, host(email), { onEmailError: (e) => errors.push(e) })).toBe("joined");
    expect(await rowsFor(email)).toHaveLength(1);
    expect(errors).toHaveLength(1);
  });

  it("the public API role can't read the waitlist", async () => {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(dsql`set local role anon`);
      return tx.execute(dsql`select count(*)::int as n from waitlist`);
    });
    expect((rows as unknown as { n: number }[])[0].n).toBe(0);
  });
});

describe("listHostWaitlist", () => {
  it("lists parents newest first and leaves out the old pros' waitlist", async () => {
    const { listHostWaitlist } = await import("@/waitlist/list");
    const quiet = createSenders({ mode: "log", outbox: new MemoryOutbox() });
    const a = unique();
    const b = unique();
    await saveWaitlistEntry(db, quiet, host(a));
    await saveWaitlistEntry(db, quiet, host(b));
    const pro = unique();
    await saveWaitlistEntry(db, quiet, { kind: "vendor", name: "Asha", email: pro, phone: "+14085550100", businessName: "Asha Decor", categories: ["Balloons & decor"], source: "direct", utm: {} } as WaitlistEntry);
    const emails = (await listHostWaitlist(db)).map((r) => r.email);
    expect(emails).not.toContain(pro);
    expect(emails.indexOf(b)).toBeLessThan(emails.indexOf(a));
  });
});
