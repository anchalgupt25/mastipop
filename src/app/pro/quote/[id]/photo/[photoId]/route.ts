// A family's picture, shown only to the signed-in pro who was asked to quote on it (flow 10).
import type { NextRequest } from "next/server";
import { config } from "@/config";
import { vendorFromSession } from "@/auth/vendor";
import { serverDb } from "@/server/db";
import { proCanSeePhoto } from "@/server/quotes";
import { vendorMedia } from "@/server/vendor-onboarding";
import { systemClock } from "@/time";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await ctx.params;
  if (!UUID.test(id) || !UUID.test(photoId)) return new Response("Not found", { status: 404 });
  const db = serverDb();
  const vendorId = await vendorFromSession({ db, clock: systemClock, config }, req.cookies.get("mp_vendor")?.value);
  if (!vendorId) return new Response("Not found", { status: 404 });
  const row = await proCanSeePhoto(db, vendorId, id, photoId);
  if (!row) return new Response("Not found", { status: 404 });
  const bytes = await vendorMedia().get(row.path);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Blob([new Uint8Array(bytes)], { type: row.type }), {
    headers: { "Content-Type": row.type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" },
  });
}
