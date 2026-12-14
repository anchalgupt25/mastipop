// GET /pro/calendar/google/callback: back from Google. Checks the state against this browser's cookie and
// the pro's session, keeps the refresh token (encrypted), reads busy times now and every day after.
import { connection, type NextRequest } from "next/server";
import { sameHash } from "@/auth/crypto";
import { vendorFromSession } from "@/auth/vendor";
import { config } from "@/config";
import { serverDb } from "@/server/db";
import { googleDeps, siteOrigin } from "@/server/pro-calendar";
import { systemClock } from "@/time";
import { connectGoogle, scheduleNextSync } from "@/vendor/google-calendar";

const STATE_COOKIE = "mp_gcal_state";

export async function GET(req: NextRequest) {
  await connection();
  const origin = siteOrigin(req.headers);
  const back = (result: string) => {
    const headers = new Headers({ location: `${origin}/pro/calendar?google=${result}`, "cache-control": "no-store" });
    headers.append("set-cookie", `${STATE_COOKIE}=; Path=/pro/calendar/google; Max-Age=0; HttpOnly; SameSite=Lax`);
    return new Response(null, { status: 303, headers });
  };
  const url = req.nextUrl;
  const state = url.searchParams.get("state") ?? "";
  const want = req.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!state || !want || !sameHash(state, want)) return back("error");
  if (url.searchParams.get("error")) return back("cancelled");
  const code = url.searchParams.get("code");
  if (!code || code.length > 2048) return back("error");
  const db = serverDb();
  const vendorId = await vendorFromSession({ db, clock: systemClock, config }, req.cookies.get("mp_vendor")?.value);
  if (!vendorId) return back("error");
  const g = googleDeps(db, origin);
  if (!g) return back("off");
  const r = await connectGoogle(g, vendorId, code);
  if (!r.ok) return back(r.reason.includes("tick the box") ? "scope" : "error");
  await scheduleNextSync(g, vendorId);
  return back("connected");
}
