// "Pick up where you left off" link from the one onboarding reminder to a pro who gave only an early
// email (step 0e). Works once, then opens their own draft on this device. A used or expired link goes
// to sign-in, where a code to the same email finds the draft too.
import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/config";
import { createVendorSession, redeemVendorLink } from "@/auth/vendor";
import { serverDb } from "@/server/db";
import { systemClock } from "@/time";

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const deps = { db: serverDb(), clock: systemClock, config };
  const r = await redeemVendorLink(deps, token);
  if (r.status !== "ok") return NextResponse.redirect(new URL("/pro/signin", req.url));
  const session = await createVendorSession(deps, r.vendorId, req.headers.get("user-agent") ?? undefined);
  const res = NextResponse.redirect(new URL("/pro", req.url));
  res.cookies.set("mp_vendor", session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: config.auth.vendor_session_days * 86_400,
  });
  return res;
}
