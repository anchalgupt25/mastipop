// A past work photo of a pro in this family's package (flow 10 part 4). Served only to the family whose
// package it is; no pro name or contact goes with it (hard rule 5).
import type { NextRequest } from "next/server";
import { config } from "@/config";
import { getIntake } from "@/intake/session";
import { serverDb } from "@/server/db";
import { pastWorkForBooking } from "@/server/past-work";
import { vendorMedia } from "@/server/vendor-onboarding";
import { systemClock } from "@/time";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const none = () => new Response("Not found", { status: 404 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return none();
  const session = req.cookies.get("mp_intake")?.value;
  if (!session) return none();
  const db = serverDb();
  const state = await getIntake({ db, clock: systemClock, config }, session).catch(() => null);
  if (!state) return none();
  const item = await pastWorkForBooking(db, state.bookingId, id);
  if (!item) return none();
  const bytes = await vendorMedia().get(item.path);
  if (!bytes) return none();
  return new Response(new Blob([new Uint8Array(bytes)], { type: item.type }), {
    headers: { "Content-Type": item.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
