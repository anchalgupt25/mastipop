// A pro's work photo or document, or a family's inspiration picture, for the founder reviewing them in /ops. Founder sign-in only; the
// bucket stays private and nothing here is public.
import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { opsUser } from "@/auth/ops";
import { inspirationPhotos, portfolioItems, vendorDocuments } from "@/db/schema";
import { serverDb } from "@/server/db";
import { vendorMedia } from "@/server/vendor-onboarding";
import { systemClock } from "@/time";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const db = serverDb();
  const who = await opsUser({ db, clock: systemClock }, req.cookies.get("mp_ops")?.value);
  if (!who) return new Response("Not found", { status: 404 });
  const [photo] = await db
    .select({ path: portfolioItems.storagePath, type: portfolioItems.contentType })
    .from(portfolioItems)
    .where(and(eq(portfolioItems.id, id), isNull(portfolioItems.removedAt)));
  const item =
    photo ??
    (await db.select({ path: vendorDocuments.storagePath, type: vendorDocuments.contentType }).from(vendorDocuments).where(eq(vendorDocuments.id, id)))[0] ??
    (await db.select({ path: inspirationPhotos.storagePath, type: inspirationPhotos.contentType }).from(inspirationPhotos).where(eq(inspirationPhotos.id, id)))[0];
  if (!item) return new Response("Not found", { status: 404 });
  const bytes = await vendorMedia().get(item.path);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Blob([new Uint8Array(bytes)], { type: item.type }), {
    headers: { "Content-Type": item.type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" },
  });
}
