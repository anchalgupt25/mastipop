"use server";
// The host's invite builder and guest list (flow 04). Only the host of this browser's booked party
// gets here; guests use /p/{slug}.
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { config } from "@/config";
import { bookings } from "@/db/schema";
import { getIntake, type IntakeState } from "@/intake/session";
import { headcount, rsvpByRange, shareText, type Headcount } from "@/invites/rules";
import { partyProgress, type Flag } from "@/package/progress";
import { serverDb } from "@/server/db";
import { addGuest, listGuests, markSent, removeGuest, type HostGuest } from "@/server/invite-guests";
import { approveDesign, clock12, ensureInvite, hostRemoveReply, hostSaveReply, logShare, replies, rotateSlug, saveDesign, type GuestReply } from "@/server/invites";
import { cityForZip } from "@/geo/zip-city";
import { SITE_URL } from "@/site";
import { friendlyDate, localDate, systemClock } from "@/time";

const deps = () => ({ db: serverDb(), clock: systemClock, config });

export interface InviteDesign {
  headline: string;
  message: string;
  fromLine: string;
  colour: "pink" | "marigold" | "mint" | "sky";
  startTime: string;
  endTime: string;
  rsvpBy: string;
}

export type InviteHostView =
  | { kind: "not_booked"; flags: Flag[] }
  | {
      kind: "invite";
      flags: Flag[];
      design: InviteDesign;
      theme: string | null;
      dateText: string;
      timeText: string;
      area: string;
      rsvpByText: string;
      rsvpRange: { min: string; max: string };
      approved: boolean;
      url: string;
      shareText: string;
      count: Headcount;
      replies: GuestReply[];
      /** Guests added by number, each with a personal link the host sends (decisions 2026-12-15). */
      guests: HostGuest[];
      error?: string;
      saved?: string;
    };

async function bookedIntake(): Promise<IntakeState | null> {
  const id = (await cookies()).get("mp_intake")?.value;
  if (!id) return null;
  try {
    const s = await getIntake(deps(), id);
    return s.intakeCompleted && s.hasEmail ? s : null;
  } catch {
    return null;
  }
}

export async function loadInvite(extra: { error?: string; saved?: string } = {}): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return { kind: "not_booked", flags: [] };
  const db = serverDb();
  const inv = await ensureInvite(deps(), state.bookingId);
  const [b] = await db.select().from(bookings).where(eq(bookings.id, state.bookingId));
  const today = localDate(systemClock.now(), config);
  const partyDate = b?.partyDate ? String(b.partyDate) : null;
  const daysToGo = partyDate ? Math.max(0, Math.round((Date.parse(`${partyDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)) : null;
  const list = inv ? await replies(db, inv.id) : [];
  const count = headcount(list);
  const flags = partyProgress(
    { started: true, stepNumber: 13, intakeCompleted: true, bookingState: b?.state ?? "INTAKE", daysToParty: daysToGo, invitesApproved: !!inv?.designApprovedAt, comingCount: count.yes.adults + count.yes.kids },
    config,
  );
  if (!inv || !partyDate) return { kind: "not_booked", flags };
  const brief = (b.brief ?? {}) as { venue_pick?: { name?: string } };
  const url = `${SITE_URL}/p/${inv.slug}`;
  return {
    kind: "invite",
    flags,
    design: {
      headline: inv.headline,
      message: inv.message,
      fromLine: inv.fromLine,
      colour: inv.colour,
      startTime: inv.startTime,
      endTime: inv.endTime ?? "",
      rsvpBy: String(inv.rsvpBy),
    },
    theme: inv.themeSnapshot,
    dateText: friendlyDate(partyDate),
    timeText: inv.endTime ? `${clock12(inv.startTime)} to ${clock12(inv.endTime)}` : clock12(inv.startTime),
    area: [brief.venue_pick?.name, cityForZip(b.zip)].filter(Boolean).join(" · ") || "South Bay",
    rsvpByText: friendlyDate(String(inv.rsvpBy)),
    rsvpRange: rsvpByRange(partyDate, today, config),
    approved: inv.designApprovedAt != null,
    url,
    shareText: shareText(inv.headline, url),
    count,
    replies: list,
    guests: await listGuests(db, state.bookingId),
    ...extra,
  };
}

export async function saveInviteDesign(design: InviteDesign): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  const r = await saveDesign(deps(), state.bookingId, design);
  return loadInvite(r.ok ? { saved: "Saved." } : { error: r.reason });
}

/** Saves any last edits, then approves (a tap: hard rule 3). Sharing turns on after this. */
export async function approveInvite(design: InviteDesign): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  const r = await saveDesign(deps(), state.bookingId, design);
  if (!r.ok) return loadInvite({ error: r.reason });
  await approveDesign(deps(), state.bookingId);
  return loadInvite({ saved: "Your invite is ready to share." });
}

export async function inviteShared(channel: string): Promise<{ ok: boolean }> {
  const state = await bookedIntake();
  if (!state) return { ok: false };
  return logShare(deps(), state.bookingId, channel);
}

export async function newInviteLink(): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  await rotateSlug(deps(), state.bookingId);
  return loadInvite({ saved: "New link made. The old link no longer works, so share this one." });
}

export interface ReplyInput {
  id?: string | null;
  guestName: string;
  response: "yes" | "maybe" | "no";
  adults: number;
  kids: number;
  allergies: string;
  note: string;
}

export async function saveReply(input: ReplyInput): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  const r = await hostSaveReply(deps(), state.bookingId, input);
  return loadInvite(r.ok ? { saved: "Guest list updated." } : { error: r.reason });
}

export async function removeReply(id: string): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  await hostRemoveReply(deps(), state.bookingId, id);
  return loadInvite({ saved: "Removed from your list." });
}

export async function addInviteGuest(input: { name: string; phone: string }): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  const r = await addGuest(deps(), state.bookingId, input);
  return loadInvite(r.ok ? { saved: `${input.name.trim().split(/\s+/)[0]} added.` } : { error: r.reason });
}

export async function removeInviteGuest(id: string): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  await removeGuest(deps(), state.bookingId, id);
  return loadInvite({ saved: "Removed from your list." });
}

/** The host tapped Send by a guest's name; their own WhatsApp or texts open with the message ready. */
export async function guestSent(id: string, via: "whatsapp" | "text"): Promise<InviteHostView> {
  const state = await bookedIntake();
  if (!state) return loadInvite();
  const r = await markSent(deps(), state.bookingId, id, via === "text" ? "text" : "whatsapp");
  return loadInvite(r.ok ? {} : { error: r.reason });
}
