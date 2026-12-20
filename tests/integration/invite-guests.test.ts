// Flow 04 (decisions 2026-12-15): guests added by number. The host sends each a personal link from their
// own WhatsApp; MastiPop sees opens and replies per guest; personal links survive a new general link.
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { config } from "@/config";
import { bookings, hosts, inviteGuests, invites } from "@/db/schema";
import { addGuest, listGuests, markSent, removeGuest } from "@/server/invite-guests";
import { approveDesign, ensureInvite, guestPage, guestReply, logGuestView, rotateSlug } from "@/server/invites";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const clock = new FakeClock(new Date("2027-01-01T18:00:00Z"));
const d = { db, clock, config };
const ids: string[] = [];
afterAll(async () => {
  for (const id of ids) await db.delete(invites).where(eq(invites.bookingId, id));
  await close();
});

async function party() {
  const [h] = await db.insert(hosts).values({ email: `ig-${Date.now()}-${Math.random()}@example.com` }).returning({ id: hosts.id });
  const [b] = await db
    .insert(bookings)
    .values({ hostId: h.id, zip: "94538", partyDate: "2027-02-20", timeOfDay: "afternoon", venueStatus: "booked", state: "BOOKED", bookedAt: new Date("2026-12-20T00:00:00Z"), brief: { occasion: "birthday", child: { names: ["Aarav"], age_turning: 5 }, venue: { address: "123 Secret Lane" } } })
    .returning({ id: bookings.id });
  ids.push(b.id);
  await ensureInvite(d, b.id);
  return b.id;
}
const codeOf = (url: string) => new URL(decodeURIComponent(url.split("text=")[1]).match(/https?:\/\/\S+/)![0]).searchParams.get("g")!;
const slugOf = async (b: string) => (await db.select({ slug: invites.slug }).from(invites).where(eq(invites.bookingId, b)))[0].slug;

describe("guests added by number", () => {
  it("adds a guest with a checked number, refuses a repeat or a bad number", async () => {
    const b = await party();
    expect(await addGuest(d, b, { name: "Priya Shah", phone: "(408) 555-1234" })).toEqual({ ok: true });
    expect(await addGuest(d, b, { name: "Priya again", phone: "+1 408 555 1234" })).toEqual({ ok: false, reason: "That number is already on your list." });
    expect((await addGuest(d, b, { name: "Ravi", phone: "555-1234" })).ok).toBe(false);
    expect((await addGuest(d, b, { name: " ", phone: "4085550000" })).ok).toBe(false);
    const [g] = await listGuests(db, b);
    expect(g).toMatchObject({ name: "Priya Shah", phoneText: "(408) 555-1234", status: "not_sent" });
    expect(g.links.whatsapp).toMatch(/^https:\/\/wa\.me\/14085551234\?text=Hi%20Priya!%20Aarav%20turns%205/);
    expect(g.links.text).toMatch(/^sms:\+14085551234\?&body=/);
  });

  it("sending needs an approved design; then sent → opened → replied, tied to that guest", async () => {
    const b = await party();
    await addGuest(d, b, { name: "Meera", phone: "4085551111" });
    await addGuest(d, b, { name: "Karan", phone: "4085552222" });
    let [meera, karan] = await listGuests(db, b);
    expect(await markSent(d, b, meera.id, "whatsapp")).toEqual({ ok: false, reason: "Approve your invite first." });
    await approveDesign(d, b);
    expect(await markSent(d, b, meera.id, "whatsapp")).toEqual({ ok: true });
    expect(await markSent(d, b, karan.id, "text")).toEqual({ ok: true });
    [meera, karan] = await listGuests(db, b);
    expect([meera.status, karan.status, karan.sentVia]).toEqual(["sent", "sent", "text"]);

    const slug = await slugOf(b);
    const code = codeOf(meera.links.whatsapp);
    await logGuestView(d, slug, code);
    const page = await guestPage(d, slug, null, code);
    expect(page).toMatchObject({ kind: "invite", invite: { guestName: "Meera", mine: null } });
    [meera] = await listGuests(db, b);
    expect(meera.status).toBe("opened");

    const r = await guestReply(d, slug, null, { guestName: "Meera", response: "yes", adults: 2, kids: 1, allergies: "", note: "" }, code);
    expect(r.ok).toBe(true);
    [meera, karan] = await listGuests(db, b);
    expect([meera.status, karan.status]).toEqual(["yes", "sent"]);

    // Opening the personal link on another phone finds the same reply, and changing it updates it.
    const again = await guestPage(d, slug, null, code);
    expect(again).toMatchObject({ invite: { mine: { response: "yes", adults: 2 } } });
    await guestReply(d, slug, null, { guestName: "Meera", response: "maybe", adults: 2, kids: 1, allergies: "", note: "" }, code);
    [meera] = await listGuests(db, b);
    expect(meera.status).toBe("maybe");
  });

  it("personal links keep working after a new general link; a code never opens another family's invite", async () => {
    const b = await party();
    const other = await party();
    await approveDesign(d, b);
    await approveDesign(d, other);
    await addGuest(d, b, { name: "Anil", phone: "4085553333" });
    const [anil] = await listGuests(db, b);
    const code = codeOf(anil.links.whatsapp);
    const oldSlug = await slugOf(b);
    await rotateSlug(d, b);
    expect(await guestPage(d, oldSlug, null)).toEqual({ kind: "not_found" });
    expect(await guestPage(d, oldSlug, null, code)).toMatchObject({ kind: "invite", invite: { guestName: "Anil" } });
    // The other family's slug with this code: their invite, and no guest name from ours.
    expect(await guestPage(d, await slugOf(other), null, code)).toMatchObject({ kind: "invite", invite: { guestName: null } });
    expect(await guestPage(d, "not-a-real-slug-at-all", null, "AAAAAAAAAAAAAAAA")).toEqual({ kind: "not_found" });
  });

  it("a removed guest's link no longer names them, and the list drops them", async () => {
    const b = await party();
    await approveDesign(d, b);
    await addGuest(d, b, { name: "Sana", phone: "4085554444" });
    const [sana] = await listGuests(db, b);
    const code = codeOf(sana.links.whatsapp);
    await removeGuest(d, b, sana.id);
    expect(await listGuests(db, b)).toEqual([]);
    expect(await guestPage(d, await slugOf(b), null, code)).toMatchObject({ invite: { guestName: null } });
    const [row] = await db.select().from(inviteGuests).where(eq(inviteGuests.id, sana.id));
    expect(row.removedAt).not.toBeNull();
  });
});
