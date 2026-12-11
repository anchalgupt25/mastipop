// "Pick up later" link from the early-save email: works once, then reopens that intake.
import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/config";
import { createHostSession, redeemInviteLink } from "@/auth/host";
import { attachToHost } from "@/intake/session";
import { serverDb } from "@/server/db";
import { hostPlanningOpen } from "@/site";
import { systemClock } from "@/time";

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  if (!hostPlanningOpen()) return NextResponse.redirect(new URL("/", req.url));
  const { token } = await ctx.params;
  const deps = { db: serverDb(), clock: systemClock, config };
  const r = await redeemInviteLink(deps, { token });
  // "Your package is ready" links go straight to the package (only that one fixed place).
  const to = req.nextUrl.searchParams.get("to") === "package" ? "/plan/package" : "/plan";
  const res = NextResponse.redirect(new URL(to, req.url));
  if (r.status === "ok") {
    const session = await createHostSession(deps, r.hostId);
    const secure = process.env.NODE_ENV === "production";
    res.cookies.set("mp_host", session.token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: config.auth.host_session_days * 86_400 });
    if (r.intakeSessionId) {
      await attachToHost(deps, { sessionId: r.intakeSessionId, hostId: r.hostId });
      res.cookies.set("mp_intake", r.intakeSessionId, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: config.privacy.anonymous_intake_retention_days * 86_400 });
    }
  }
  return res;
}
