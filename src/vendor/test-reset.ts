// Test builds only: "Start over" lets the founder run vendor sign-up again and again on one phone.
// The old draft stays in the database (nothing is deleted), but it gives up its phone and email so
// the same number can sign up fresh, and the code-send limits for that number and this device reset.
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import type { Database } from "@/db";
import { authDevices, vendorCodes, vendors } from "@/db/schema";

/** On only in a local dev build that can't send anything real. */
export function testToolsOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === "development" && env.SEND_MODE !== "live";
}

export async function releaseTestVendor(db: Database, vendorId: string, ip: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [v] = await tx.select({ phone: vendors.phone, email: vendors.email, notes: vendors.notes }).from(vendors).where(eq(vendors.id, vendorId));
    if (!v) return;
    const destinations = [v.phone, v.email].filter((d): d is string => !!d);
    await tx
      .update(vendors)
      .set({ phone: null, phoneVerifiedAt: null, email: null, emailVerifiedAt: null, notes: [v.notes, "Test run, released by Start over."].filter(Boolean).join("\n") })
      .where(eq(vendors.id, vendorId));
    await tx
      .delete(vendorCodes)
      .where(or(eq(vendorCodes.vendorId, vendorId), eq(vendorCodes.ip, ip), destinations.length ? inArray(vendorCodes.destination, destinations) : undefined));
    await tx
      .update(authDevices)
      .set({ revokedAt: new Date() })
      .where(and(eq(authDevices.userKind, "vendor"), eq(authDevices.userId, vendorId), isNull(authDevices.revokedAt)));
  });
}
