// Flow 04 (decisions 2026-12-15): guests the host adds by number. Each gets a personal link
// (/p/{slug}?g={code}) that the host sends from their own WhatsApp or texts. MastiPop never messages a
// guest who hasn't agreed to hear from it; the number only opens the host's own app with the message
// ready. The code ties the guest's open and RSVP to them, so the host sees who hasn't answered.
import { randomBytes } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { inviteGuests, invites, rsvps } from "@/db/schema";
import { logFunnel } from "@/intake/funnel";
import { guestMessage, guestStatus, normalizePhone, sendLinks, showPhone, type GuestStatus } from "@/invites/rules";
import { SITE_URL } from "@/site";
import type { InviteDeps } from "./invites";

/** 96 random bits, URL-safe, 16 characters. */
const newCode = () => randomBytes(12).toString("base64url");

export interface HostGuest {
  id: string;
  name: string;
  phoneText: string;
  status: GuestStatus;
  sentVia: "whatsapp" | "text" | null;
  links: { whatsapp: string; text: string };
}

type Result = { ok: true } | { ok: false; reason: string };

async function inviteOf(db: Database, bookingId: string) {
  const [inv] = await db.select().from(invites).where(eq(invites.bookingId, bookingId));
  return inv ?? null;
}

export const personalUrl = (slug: string, code: string) => `${SITE_URL}/p/${slug}?g=${code}`;

export async function listGuests(db: Database, bookingId: string): Promise<HostGuest[]> {
  const inv = await inviteOf(db, bookingId);
  if (!inv) return [];
  const rows = await db
    .select({ g: inviteGuests, response: rsvps.response, rsvpRemoved: rsvps.removedAt })
    .from(inviteGuests)
    .leftJoin(rsvps, eq(rsvps.id, inviteGuests.rsvpId))
    .where(and(eq(inviteGuests.inviteId, inv.id), isNull(inviteGuests.removedAt)))
    .orderBy(asc(inviteGuests.createdAt));
  return rows.map(({ g, response, rsvpRemoved }) => ({
    id: g.id,
    name: g.name,
    phoneText: showPhone(g.phone),
    status: guestStatus({ sentAt: g.sentAt, openedAt: g.openedAt, response: rsvpRemoved ? null : (response ?? null) }),
    sentVia: g.sentVia,
    links: sendLinks(g.phone, guestMessage(inv.headline, g.name, personalUrl(inv.slug, g.code))),
  }));
}

export async function addGuest(d: InviteDeps, bookingId: string, input: { name: string; phone: string }): Promise<Result> {
  const inv = await inviteOf(d.db, bookingId);
  if (!inv) return { ok: false, reason: "Please open your invite first." };
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) return { ok: false, reason: "Please add the guest's name." };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, reason: "Please check the number. For outside the US, start with + and the country code." };
  const [{ n }] = await d.db
    .select({ n: sql<number>`count(*)::int` })
    .from(inviteGuests)
    .where(and(eq(inviteGuests.inviteId, inv.id), isNull(inviteGuests.removedAt)));
  if (n >= d.config.invites.max_replies_per_invite) return { ok: false, reason: "Your guest list is full." };
  const made = await d.db.insert(inviteGuests).values({ inviteId: inv.id, name, phone, code: newCode() }).onConflictDoNothing().returning({ id: inviteGuests.id });
  if (!made.length) return { ok: false, reason: "That number is already on your list." };
  await logFunnel(d.db, { sessionId: inv.id, bookingId, event: "invite_guest_added", props: {}, source: "server" });
  return { ok: true };
}

export async function removeGuest(d: InviteDeps, bookingId: string, guestId: string): Promise<void> {
  const inv = await inviteOf(d.db, bookingId);
  if (!inv) return;
  await d.db
    .update(inviteGuests)
    .set({ removedAt: d.clock.now(), updatedAt: d.clock.now() })
    .where(and(eq(inviteGuests.id, guestId), eq(inviteGuests.inviteId, inv.id)));
}

/** The host tapped Send for this guest (sharing needs an approved design, as for the link). */
export async function markSent(d: InviteDeps, bookingId: string, guestId: string, via: "whatsapp" | "text"): Promise<Result> {
  const inv = await inviteOf(d.db, bookingId);
  if (!inv?.designApprovedAt) return { ok: false, reason: "Approve your invite first." };
  const done = await d.db
    .update(inviteGuests)
    .set({ sentAt: sql`coalesce(${inviteGuests.sentAt}, now())`, sentVia: via, updatedAt: d.clock.now() })
    .where(and(eq(inviteGuests.id, guestId), eq(inviteGuests.inviteId, inv.id), isNull(inviteGuests.removedAt)))
    .returning({ id: inviteGuests.id });
  if (!done.length) return { ok: false, reason: "That guest isn't on your list any more." };
  await logFunnel(d.db, { sessionId: inv.id, bookingId, event: "invite_shared", props: { channel: via, kind: "personal" }, source: "server" });
  return { ok: true };
}

/** The guest for this personal code on this invite, if any (never across invites). */
export async function guestByCode(db: Database, inviteId: string, code: string | null | undefined) {
  if (!code || !/^[A-Za-z0-9_-]{16}$/.test(code)) return null;
  const [g] = await db
    .select()
    .from(inviteGuests)
    .where(and(eq(inviteGuests.inviteId, inviteId), eq(inviteGuests.code, code), isNull(inviteGuests.removedAt)));
  return g ?? null;
}

/** First open of a personal link. */
export async function markOpened(d: InviteDeps, guestId: string): Promise<void> {
  await d.db.update(inviteGuests).set({ openedAt: d.clock.now(), updatedAt: d.clock.now() }).where(and(eq(inviteGuests.id, guestId), isNull(inviteGuests.openedAt)));
}

/** Ties a reply sent from a personal link to that guest (the first reply wins; later edits update it). */
export async function linkReply(d: InviteDeps, guestId: string, rsvpId: string): Promise<void> {
  await d.db.update(inviteGuests).set({ rsvpId, updatedAt: d.clock.now() }).where(and(eq(inviteGuests.id, guestId), isNull(inviteGuests.rsvpId)));
}
