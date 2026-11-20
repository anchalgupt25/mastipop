// A vendor's own work photo, served only to that signed-in vendor. The bucket is private; nothing here
// is public until the founder approves the vendor (later slices serve approved photos to hosts).
import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { config } from "@/config";
import { vendorFromSession } from "@/auth/vendor";
import { portfolioItems } from "@/db/schema";
import { serverDb } from "@/server/db";
import { vendorMedia } from "@/server/vendor-onboarding";
import { systemClock } from "@/time";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const db = serverDb();
  const vendorId = await vendorFromSession({ db, clock: systemClock, config }, req.cookies.get("mp_vendor")?.value);
  if (!vendorId) return new Response("Not found", { status: 404 });
  const [item] = await db
    .select({ path: portfolioItems.storagePath, type: portfolioItems.contentType })
    .from(portfolioItems)
    .where(and(eq(portfolioItems.id, id), eq(portfolioItems.vendorId, vendorId), isNull(portfolioItems.removedAt)));
  if (!item) return new Response("Not found", { status: 404 });
  const bytes = await vendorMedia().get(item.path);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Blob([new Uint8Array(bytes)], { type: item.type }), {
    headers: { "Content-Type": item.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
