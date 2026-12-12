// Invites and guest RSVP (flow 04). The host shares the link from their own phone; MastiPop never
// messages guests (decisions 2026-12-10). A guest reaches the invite only by its unguessable slug
// and sees no pro names or prices (hard rule 5); the full address only after they RSVP, and only
// once the venue is booked.
import { randomBytes } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { hmac, newToken } from "@/auth/crypto";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, invites, rsvps } from "@/db/schema";
import { cityForZip } from "@/geo/zip-city";
import { logFunnel } from "@/intake/funnel";
import { checkDesign, checkRsvp, draftInvite, headcount, type DesignInput, type Headcount, type RsvpInput, type RsvpResponse } from "@/invites/rules";
import { friendlyDate, localDate, type Clock } from "@/time";

export interface InviteDeps {
  db: Database;
  clock: Clock;
  config: Config;
}

/** 128 bits, URL-safe (flow 04: unguessable, can be rotated). */
export const newSlug = () => randomBytes(16).toString("base64url");

type Booking = typeof bookings.$inferSelect;
type Invite = typeof invites.$inferSelect;

interface Brief {
  occasion?: string;
  child?: { names?: string[]; age_turning?: number | null };
  theme?: string;
  time_of_day?: string;
  venue?: { address?: string; parking?: string };
  venue_pick?: { name?: string };
}

const isBooked = (b: Booking) => b.bookedAt != null && b.partyDate != null;

/** The booked party's invite, drafted on first visit (flow 04: "a draft exists without the host starting one"). */
export async function ensureInvite(d: InviteDeps, bookingId: string): Promise<Invite | null> {
  const [b] = await d.db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b || !isBooked(b)) return null;
  const [have] = await d.db.select().from(invites).where(eq(invites.bookingId, bookingId));
  if (have) return have;
  const brief = b.brief as Brief;
  const draft = draftInvite({ ...brief, time_of_day: b.timeOfDay ?? brief.time_of_day }, String(b.partyDate), localDate(d.clock.now(), d.config), d.config);
  const [made] = await d.db
    .insert(invites)
    .values({ bookingId, slug: newSlug(), ...draft, themeSnapshot: b.theme ?? brief.theme ?? null })
    .onConflictDoNothing({ target: invites.bookingId })
    .returning();
  if (!made) {
    const [again] = await d.db.select().from(invites).where(eq(invites.bookingId, bookingId));
    return again ?? null;
  }
  await logFunnel(d.db, { sessionId: made.id, bookingId, hostId: b.hostId ?? undefined, event: "invite_drafted", props: { kind: "after_booking" }, source: "server" });
  return made;
}

export async function saveDesign(d: InviteDeps, bookingId: string, input: DesignInput): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [b] = await d.db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b || !isBooked(b)) return { ok: false, reason: "Invites open once your party is booked." };
  const checked = checkDesign(input, String(b.partyDate), localDate(d.clock.now(), d.config), d.config);
  if (!checked.ok) return checked;
  await d.db
    .update(invites)
    .set({ ...checked.value, updatedAt: d.clock.now(), version: sql`${invites.version} + 1` })
    .where(eq(invites.bookingId, bookingId));
  return { ok: true };
}

/** Approving the design (a tap, hard rule 3) is what turns on sharing. */
export async function approveDesign(d: InviteDeps, bookingId: string): Promise<void> {
  const [inv] = await d.db
    .update(invites)
    .set({ designApprovedAt: d.clock.now(), updatedAt: d.clock.now() })
    .where(and(eq(invites.bookingId, bookingId), isNull(invites.designApprovedAt)))
    .returning();
  if (inv) await logFunnel(d.db, { sessionId: inv.id, bookingId, event: "invite_design_approved", props: {}, source: "server" });
}

/** A new link; the old one stops working. Guests who already replied can still change their reply on the new link. */
export async function rotateSlug(d: InviteDeps, bookingId: string): Promise<void> {
  await d.db.update(invites).set({ slug: newSlug(), updatedAt: d.clock.now() }).where(eq(invites.bookingId, bookingId));
}

export async function logShare(d: InviteDeps, bookingId: string, channel: string): Promise<{ ok: boolean }> {
  const [inv] = await d.db.select().from(invites).where(eq(invites.bookingId, bookingId));
  // The API refuses sharing an unapproved design (flow 04 acceptance).
  if (!inv?.designApprovedAt) return { ok: false };
  const ch = ["whatsapp", "text", "share", "copy"].includes(channel) ? channel : "other";
  await logFunnel(d.db, { sessionId: inv.id, bookingId, event: "invite_shared", props: { channel: ch }, source: "server" });
  return { ok: true };
}

export interface GuestReply {
  id: string;
  guestName: string;
  response: RsvpResponse;
  adults: number;
  kids: number;
  allergies: string | null;
  note: string | null;
  source: "link" | "host_entered";
  updatedText: string;
}

export async function replies(db: Database, inviteId: string): Promise<GuestReply[]> {
  const rows = await db
    .select()
    .from(rsvps)
    .where(and(eq(rsvps.inviteId, inviteId), isNull(rsvps.removedAt)))
    .orderBy(asc(rsvps.createdAt));
  return rows.map((r) => ({
    id: r.id,
    guestName: r.guestName,
    response: r.response,
    adults: r.adults,
    kids: r.kids,
    allergies: r.allergies,
    note: r.note,
    source: r.source,
    updatedText: friendlyDate(localDate(r.updatedAt)),
  }));
}

export async function partyHeadcount(db: Database, bookingId: string): Promise<Headcount | null> {
  const [inv] = await db.select({ id: invites.id }).from(invites).where(eq(invites.bookingId, bookingId));
  return inv ? headcount(await replies(db, inv.id)) : null;
}

/** The host adds or edits a reply that came by WhatsApp or in person. */
export async function hostSaveReply(
  d: InviteDeps,
  bookingId: string,
  input: RsvpInput & { id?: string | null },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [inv] = await d.db.select().from(invites).where(eq(invites.bookingId, bookingId));
  if (!inv) return { ok: false, reason: "Please open your invite first." };
  const checked = checkRsvp(input, d.config);
  if (!checked.ok) return checked;
  if (input.id) {
    const done = await d.db
      .update(rsvps)
      .set({ ...checked.value, updatedAt: d.clock.now() })
      .where(and(eq(rsvps.id, input.id), eq(rsvps.inviteId, inv.id), isNull(rsvps.removedAt)))
      .returning({ id: rsvps.id });
    return done.length ? { ok: true } : { ok: false, reason: "That reply isn't on your list any more." };
  }
  if (await tooMany(d, inv.id)) return { ok: false, reason: "Your guest list is full." };
  await d.db.insert(rsvps).values({ inviteId: inv.id, ...checked.value, source: "host_entered" });
  return { ok: true };
}

export async function hostRemoveReply(d: InviteDeps, bookingId: string, rsvpId: string): Promise<void> {
  const [inv] = await d.db.select().from(invites).where(eq(invites.bookingId, bookingId));
  if (!inv) return;
  await d.db
    .update(rsvps)
    .set({ removedAt: d.clock.now(), updatedAt: d.clock.now() })
    .where(and(eq(rsvps.id, rsvpId), eq(rsvps.inviteId, inv.id)));
}

async function tooMany(d: InviteDeps, inviteId: string): Promise<boolean> {
  const [{ n }] = await d.db
    .select({ n: sql<number>`count(*)::int` })
    .from(rsvps)
    .where(and(eq(rsvps.inviteId, inviteId), isNull(rsvps.removedAt)));
  return n >= d.config.invites.max_replies_per_invite;
}

// ---------- Guest side ----------

export interface GuestInvite {
  inviteId: string;
  headline: string;
  message: string;
  fromLine: string;
  colour: Invite["colour"];
  theme: string | null;
  dateText: string;
  timeText: string;
  /** "Lakeview Clubhouse · Fremont", or just the city. Never the street address before an RSVP. */
  area: string;
  rsvpByText: string;
  past: boolean;
  /** This browser's own reply, if it has one. */
  mine: { response: RsvpResponse; guestName: string; adults: number; kids: number; allergies: string | null; note: string | null } | null;
  /** Only after a yes or maybe, and only once the venue is booked. */
  address: { street: string; parking: string | null } | null;
  addressComingSoon: boolean;
  calendar: { start: string; end: string } | null;
  firstName: string | null;
}

export type GuestPage = { kind: "invite"; invite: GuestInvite } | { kind: "not_found" } | { kind: "not_ready" };

async function bySlug(db: Database, slug: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(slug)) return null;
  const [row] = await db.select({ inv: invites, b: bookings }).from(invites).innerJoin(bookings, eq(bookings.id, invites.bookingId)).where(eq(invites.slug, slug));
  return row ?? null;
}

async function mineFor(db: Database, inviteId: string, token: string | null) {
  if (!token) return null;
  const [r] = await db
    .select()
    .from(rsvps)
    .where(and(eq(rsvps.inviteId, inviteId), eq(rsvps.editTokenHash, hmac(token)), isNull(rsvps.removedAt)));
  return r ?? null;
}

export async function guestPage(d: InviteDeps, slug: string, token: string | null): Promise<GuestPage> {
  const row = await bySlug(d.db, slug);
  if (!row) return { kind: "not_found" };
  const { inv, b } = row;
  if (!inv.designApprovedAt || !b.partyDate) return { kind: "not_ready" };
  const brief = b.brief as Brief;
  const r = await mineFor(d.db, inv.id, token);
  const partyDate = String(b.partyDate);
  const city = cityForZip(b.zip);
  const venueName = brief.venue_pick?.name?.trim() || null;
  const going = r != null && r.response !== "no";
  const venueBooked = b.venueStatus === "booked" && !!brief.venue?.address;
  return {
    kind: "invite",
    invite: {
      inviteId: inv.id,
      headline: inv.headline,
      message: inv.message,
      fromLine: inv.fromLine,
      colour: inv.colour,
      theme: inv.themeSnapshot,
      dateText: friendlyDate(partyDate),
      timeText: inv.endTime ? `${clock12(inv.startTime)} to ${clock12(inv.endTime)}` : clock12(inv.startTime),
      area: [venueName, city].filter(Boolean).join(" · ") || "South Bay",
      rsvpByText: friendlyDate(inv.rsvpBy),
      past: partyDate < localDate(d.clock.now(), d.config),
      mine: r ? { response: r.response, guestName: r.guestName, adults: r.adults, kids: r.kids, allergies: r.allergies, note: r.note } : null,
      address: going && venueBooked ? { street: brief.venue!.address!, parking: brief.venue?.parking ?? null } : null,
      addressComingSoon: going && !venueBooked,
      calendar: going ? { start: `${partyDate}T${inv.startTime}`, end: `${partyDate}T${inv.endTime ?? inv.startTime}` } : null,
      firstName: brief.child?.names?.[0] ?? null,
    },
  };
}

/** Logs a guest's first look (no personal data). */
export async function logGuestView(d: InviteDeps, slug: string): Promise<void> {
  const row = await bySlug(d.db, slug);
  if (row?.inv.designApprovedAt) await logFunnel(d.db, { sessionId: row.inv.id, bookingId: row.b.id, event: "guest_view", props: {}, source: "server" });
}

/** Saves a guest's reply. Returns the token this browser keeps to change it later. */
export async function guestReply(
  d: InviteDeps,
  slug: string,
  token: string | null,
  input: RsvpInput,
): Promise<{ ok: true; token: string } | { ok: false; reason: string }> {
  const row = await bySlug(d.db, slug);
  if (!row || !row.inv.designApprovedAt || !row.b.partyDate) return { ok: false, reason: "This invite isn't open." };
  if (String(row.b.partyDate) < localDate(d.clock.now(), d.config)) return { ok: false, reason: "This party has already happened." };
  const checked = checkRsvp(input, d.config);
  if (!checked.ok) return checked;
  const mine = await mineFor(d.db, row.inv.id, token);
  if (mine) {
    await d.db.update(rsvps).set({ ...checked.value, updatedAt: d.clock.now() }).where(eq(rsvps.id, mine.id));
  } else {
    if (await tooMany(d, row.inv.id)) return { ok: false, reason: "This guest list is full. Please message the family." };
    token = newToken();
    await d.db.insert(rsvps).values({ inviteId: row.inv.id, ...checked.value, source: "link", editTokenHash: hmac(token) });
  }
  await logFunnel(d.db, { sessionId: row.inv.id, bookingId: row.b.id, event: "rsvp", props: { choice: checked.value.response }, source: "server" });
  return { ok: true, token: token! };
}

/** "15:00" → "3 pm", "10:30" → "10:30 am". */
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}
