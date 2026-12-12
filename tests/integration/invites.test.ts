// Flow 04 acceptance criteria against the local database.
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "@/config";
import { bookings, funnelEvents, hosts, invites, rsvps } from "@/db/schema";
import { approveDesign, ensureInvite, guestPage, guestReply, hostRemoveReply, hostSaveReply, logShare, partyHeadcount, replies, rotateSlug, saveDesign } from "@/server/invites";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const clock = new FakeClock(new Date("2027-01-01T18:00:00Z"));
const d = { db, clock, config };
const ids: string[] = [];

async function party(opts: { booked?: boolean; venueBooked?: boolean } = {}) {
  const [h] = await db.insert(hosts).values({ email: `inv-${Date.now()}-${Math.random()}@example.com` }).returning({ id: hosts.id });
  const brief = {
    occasion: "birthday",
    child: { names: ["Aarav"], age_turning: 5 },
    theme: "Pastel jungle",
    venue_pick: { name: "Lakeview Clubhouse" },
    venue: { address: "123 Secret Lane, Fremont CA", parking: "Behind the building" },
  };
  const [b] = await db
    .insert(bookings)
    .values({
      hostId: h.id,
      zip: "94538",
      partyDate: "2027-02-20",
      timeOfDay: "afternoon",
      theme: "Pastel jungle",
      venueStatus: opts.venueBooked === false ? "tentative" : "booked",
      brief,
      state: opts.booked === false ? "PACKAGE_SHOWN" : "BOOKED",
      bookedAt: opts.booked === false ? null : new Date("2026-12-20T00:00:00Z"),
    })
    .returning({ id: bookings.id });
  ids.push(b.id);
  return b.id;
}

beforeAll(() => clock.set(new Date("2027-01-01T18:00:00Z")));
afterAll(async () => {
  for (const id of ids) {
    const [inv] = await db.select({ id: invites.id }).from(invites).where(eq(invites.bookingId, id));
    if (inv) await db.delete(invites).where(eq(invites.id, inv.id));
  }
  await close();
});

const yes = { guestName: "Priya", response: "yes", adults: 2, kids: 1, allergies: "Peanuts", note: "So excited" };

describe("invites", () => {
  it("a booked party gets a draft without the host starting one; an unbooked one doesn't", async () => {
    const b = await party();
    const inv = await ensureInvite(d, b);
    expect(inv).toMatchObject({ headline: "Aarav turns 5", startTime: "15:00", rsvpBy: "2027-02-10", designApprovedAt: null });
    expect(inv!.slug.length).toBeGreaterThanOrEqual(22);
    expect((await ensureInvite(d, b))!.id).toBe(inv!.id);
    const events = await db.select().from(funnelEvents).where(and(eq(funnelEvents.bookingId, b), eq(funnelEvents.event, "invite_drafted")));
    expect(events).toHaveLength(1);
    expect(await ensureInvite(d, await party({ booked: false }))).toBeNull();
  });

  it("an unapproved design can't be shared or opened by guests", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    expect(await logShare(d, b, "whatsapp")).toEqual({ ok: false });
    expect(await guestPage(d, inv.slug, null)).toEqual({ kind: "not_ready" });
    expect(await guestReply(d, inv.slug, null, yes)).toMatchObject({ ok: false });
    await approveDesign(d, b);
    expect(await logShare(d, b, "whatsapp")).toEqual({ ok: true });
  });

  it("the host can edit the words, but not an RSVP-by date after T−7", async () => {
    const b = await party();
    await ensureInvite(d, b);
    const design = { headline: "Aarav is 5", message: "Come play", fromLine: "Love, the Guptas", colour: "mint", startTime: "16:00", endTime: "18:00", rsvpBy: "2027-02-14" };
    expect(await saveDesign(d, b, design)).toMatchObject({ ok: false });
    expect(await saveDesign(d, b, { ...design, rsvpBy: "2027-02-13" })).toEqual({ ok: true });
    const [inv] = await db.select().from(invites).where(eq(invites.bookingId, b));
    expect(inv).toMatchObject({ headline: "Aarav is 5", colour: "mint", rsvpBy: "2027-02-13" });
  });

  it("guest page: no address in the response before an RSVP, then the address after a yes", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    const before = await guestPage(d, inv.slug, null);
    expect(JSON.stringify(before)).not.toContain("Secret Lane");
    expect(before).toMatchObject({ kind: "invite", invite: { area: "Lakeview Clubhouse · Fremont", address: null, mine: null, timeText: "3 pm to 5:30 pm" } });
    const r = await guestReply(d, inv.slug, null, yes);
    expect(r.ok).toBe(true);
    const token = r.ok ? r.token : "";
    const after = await guestPage(d, inv.slug, token);
    expect(after).toMatchObject({ invite: { address: { street: "123 Secret Lane, Fremont CA", parking: "Behind the building" }, mine: { response: "yes", adults: 2, kids: 1 } } });
    // Someone else's browser (no token, or a made-up one) still gets no address.
    expect(JSON.stringify(await guestPage(d, inv.slug, "not-a-real-token"))).not.toContain("Secret Lane");
    // A guest who can't come gets no address.
    const no = await guestReply(d, inv.slug, null, { ...yes, guestName: "Ravi", response: "no" });
    expect(JSON.stringify(await guestPage(d, inv.slug, no.ok ? no.token : ""))).not.toContain("Secret Lane");
  });

  it("a tentative venue shows no address even after a yes", async () => {
    const b = await party({ venueBooked: false });
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    const r = await guestReply(d, inv.slug, null, yes);
    const page = await guestPage(d, inv.slug, r.ok ? r.token : "");
    expect(JSON.stringify(page)).not.toContain("Secret Lane");
    expect(page).toMatchObject({ invite: { address: null, addressComingSoon: true } });
  });

  it("a guest changes their reply with their token instead of adding a second one", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    const r = await guestReply(d, inv.slug, null, yes);
    const token = r.ok ? r.token : "";
    await guestReply(d, inv.slug, token, { ...yes, response: "maybe", kids: 2 });
    const list = await replies(db, inv.id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ response: "maybe", kids: 2 });
  });

  it("the host's list separates adults and kids, and the host can add, edit and remove replies", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    await guestReply(d, inv.slug, null, yes);
    await guestReply(d, inv.slug, null, { ...yes, guestName: "Meera", adults: 1, kids: 2, allergies: "Eggless" });
    await guestReply(d, inv.slug, null, { ...yes, guestName: "Sam", response: "maybe", adults: 2, kids: 0 });
    expect(await hostSaveReply(d, b, { ...yes, guestName: "Nani", adults: 1, kids: 0, allergies: "", note: "" })).toEqual({ ok: true });
    expect(await partyHeadcount(db, b)).toEqual({ yes: { replies: 3, adults: 4, kids: 3 }, maybe: { replies: 1, adults: 2, kids: 0 }, no: { replies: 0 } });
    const list = await replies(db, inv.id);
    const nani = list.find((x) => x.guestName === "Nani")!;
    expect(nani.source).toBe("host_entered");
    await hostSaveReply(d, b, { ...yes, id: nani.id, guestName: "Nani", adults: 2, kids: 0, allergies: "", note: "" });
    await hostRemoveReply(d, b, list.find((x) => x.guestName === "Sam")!.id);
    expect(await partyHeadcount(db, b)).toEqual({ yes: { replies: 3, adults: 5, kids: 3 }, maybe: { replies: 0, adults: 0, kids: 0 }, no: { replies: 0 } });
  });

  it("a host can't touch another party's replies", async () => {
    const a = await party();
    const other = await party();
    const inv = (await ensureInvite(d, a))!;
    await ensureInvite(d, other);
    await approveDesign(d, a);
    await guestReply(d, inv.slug, null, yes);
    const [row] = await replies(db, inv.id);
    expect(await hostSaveReply(d, other, { ...yes, id: row.id })).toMatchObject({ ok: false });
    await hostRemoveReply(d, other, row.id);
    expect(await replies(db, inv.id)).toHaveLength(1);
  });

  it("a new link stops the old one; the guest's reply survives", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    const r = await guestReply(d, inv.slug, null, yes);
    await rotateSlug(d, b);
    const [fresh] = await db.select().from(invites).where(eq(invites.bookingId, b));
    expect(fresh.slug).not.toBe(inv.slug);
    expect(await guestPage(d, inv.slug, null)).toEqual({ kind: "not_found" });
    expect(await guestPage(d, fresh.slug, r.ok ? r.token : "")).toMatchObject({ invite: { mine: { response: "yes" } } });
  });

  it("the guest page carries no pro names or prices", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    const page = JSON.stringify(await guestPage(d, inv.slug, null));
    expect(page).not.toMatch(/\$|cents|vendor|price/i);
  });

  it("no RSVPs once the party has passed", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    clock.set(new Date("2027-02-22T18:00:00Z"));
    expect(await guestReply(d, inv.slug, null, yes)).toMatchObject({ ok: false, reason: "This party has already happened." });
    clock.set(new Date("2027-01-01T18:00:00Z"));
  });

  it("stores only a hash of the guest's token", async () => {
    const b = await party();
    const inv = (await ensureInvite(d, b))!;
    await approveDesign(d, b);
    const r = await guestReply(d, inv.slug, null, yes);
    const [row] = await db.select().from(rsvps).where(eq(rsvps.inviteId, inv.id));
    expect(row.editTokenHash).not.toBe(r.ok ? r.token : "");
    expect(row.editTokenHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
