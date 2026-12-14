// The family's own inspiration picture, shown back to them in the chat. Only the browser whose intake
// owns the picture can see it; the bucket stays private.
import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { inspirationPhotos, intakeSessions } from "@/db/schema";
import { serverDb } from "@/server/db";
import { vendorMedia } from "@/server/vendor-onboarding";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = req.cookies.get("mp_intake")?.value;
  if (!UUID.test(id) || !session || !UUID.test(session)) return new Response("Not found", { status: 404 });
  const db = serverDb();
  const [row] = await db
    .select({ path: inspirationPhotos.storagePath, type: inspirationPhotos.contentType })
    .from(inspirationPhotos)
    .innerJoin(intakeSessions, eq(intakeSessions.bookingId, inspirationPhotos.bookingId))
    .where(and(eq(inspirationPhotos.id, id), eq(intakeSessions.id, session), isNull(inspirationPhotos.removedAt)));
  if (!row) return new Response("Not found", { status: 404 });
  const bytes = await vendorMedia().get(row.path);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Blob([new Uint8Array(bytes)], { type: row.type }), {
    headers: { "Content-Type": row.type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" },
  });
}
