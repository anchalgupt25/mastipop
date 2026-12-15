"use server";
// The guest invite page (flow 04, /p/{slug}): no login. The guest's own browser keeps a token so
// they can change their reply; the server stores only its hash. What the guest types is data
// passed to the host, never instructions (hard rule 6).
import { cookies } from "next/headers";
import { config } from "@/config";
import type { RsvpResponse } from "@/invites/rules";
import { serverDb } from "@/server/db";
import { guestPage, guestReply, logGuestView, type GuestPage } from "@/server/invites";
import { systemClock } from "@/time";

const deps = () => ({ db: serverDb(), clock: systemClock, config });
const cookieName = (inviteId: string) => `mp_rsvp_${inviteId.replace(/-/g, "")}`;

async function tokenFor(inviteId: string): Promise<string | null> {
  return (await cookies()).get(cookieName(inviteId))?.value ?? null;
}

/** `g` is a guest's personal code from their own link (flow 04, decisions 2026-12-15). */
export async function openInvite(slug: string, firstLoad = false, g: string | null = null): Promise<GuestPage> {
  const d = deps();
  const bare = await guestPage(d, slug, null, g);
  if (bare.kind !== "invite") return bare;
  const token = await tokenFor(bare.invite.inviteId);
  if (firstLoad && (!token || g)) await logGuestView(d, slug, g);
  return token ? guestPage(d, slug, token, g) : bare;
}

export interface GuestReplyInput {
  guestName: string;
  response: RsvpResponse;
  adults: number;
  kids: number;
  allergies: string;
  note: string;
}

export async function sendReply(slug: string, input: GuestReplyInput, g: string | null = null): Promise<{ page: GuestPage; error?: string }> {
  const d = deps();
  const bare = await guestPage(d, slug, null, g);
  if (bare.kind !== "invite") return { page: bare };
  const name = cookieName(bare.invite.inviteId);
  const jar = await cookies();
  const r = await guestReply(d, slug, jar.get(name)?.value ?? null, input, g);
  if (!r.ok) return { page: await openInvite(slug, false, g), error: r.reason };
  jar.set(name, r.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/p",
    maxAge: 60 * 60 * 24 * 180,
  });
  return { page: await guestPage(d, slug, r.token, g) };
}

export async function plannedWithClick(slug: string): Promise<void> {
  const bare = await guestPage(deps(), slug, null);
  if (bare.kind !== "invite") return;
  const { logFunnel } = await import("@/intake/funnel");
  await logFunnel(serverDb(), { sessionId: bare.invite.inviteId, event: "planned_with_click", props: {}, source: "server" });
}
