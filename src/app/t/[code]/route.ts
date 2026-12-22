// A private tester link, mastipop.com/t/{code} (decisions 2026-12-22): opens the parents' planning for
// this tester on this browser, even while it's off for the public. Every party planned from here is a
// test run. A wrong or removed code just goes home.
import { NextResponse, type NextRequest } from "next/server";
import { logFunnel } from "@/intake/funnel";
import { serverDb } from "@/server/db";
import { TESTER_COOKIE } from "@/server/tester";
import { testerFor } from "@/testers";

export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const name = testerFor(code);
  if (!name) return NextResponse.redirect(new URL("/", req.url));
  const res = NextResponse.redirect(new URL("/plan", req.url));
  res.cookies.set(TESTER_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 86_400 });
  await logFunnel(serverDb(), { sessionId: crypto.randomUUID(), event: "tester_link_open", props: {}, source: "server" });
  return res;
}
