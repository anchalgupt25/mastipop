// "Your invite to try MastiPop" link for waitlist parents: signs them in once, then opens Mia.
import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/config";
import { createHostSession, redeemInviteLink } from "@/auth/host";
import { logFunnel } from "@/intake/funnel";
import { serverDb } from "@/server/db";
import { hostPlanningOpen } from "@/site";
import { systemClock } from "@/time";

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  if (!hostPlanningOpen()) return NextResponse.redirect(new URL("/", req.url));
  const { token } = await ctx.params;
  const deps = { db: serverDb(), clock: systemClock, config };
  const r = await redeemInviteLink(deps, { token });
  const res = NextResponse.redirect(new URL("/plan?src=waitlist-invite", req.url));
  if (r.status === "ok") {
    const session = await createHostSession(deps, r.hostId);
    res.cookies.set("mp_host", session.token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: config.auth.host_session_days * 86_400 });
    res.cookies.delete("mp_intake");
  }
  await logFunnel(serverDb(), { sessionId: crypto.randomUUID(), event: "host_invite_link_open", props: { valid: r.status === "ok" ? "yes" : r.status }, source: "server" });
  return res;
}
