// GET /pro/calendar/google/start: the signed-in pro's Connect button. Sends them to Google's own consent
// screen (busy times only), with a one-time state value kept in an httpOnly cookie for the way back.
import { connection, type NextRequest } from "next/server";
import { newToken } from "@/auth/crypto";
import { vendorFromSession } from "@/auth/vendor";
import { config } from "@/config";
import { serverDb } from "@/server/db";
import { siteOrigin } from "@/server/pro-calendar";
import { systemClock } from "@/time";
import { authUrl, googleSetup } from "@/vendor/google-calendar";

const STATE_COOKIE = "mp_gcal_state";

export async function GET(req: NextRequest) {
  await connection();
  const origin = siteOrigin(req.headers);
  const vendorId = await vendorFromSession({ db: serverDb(), clock: systemClock, config }, req.cookies.get("mp_vendor")?.value);
  if (!vendorId) return Response.redirect(`${origin}/pro/signin`, 303);
  const google = googleSetup(process.env, origin);
  if (!google) return Response.redirect(`${origin}/pro/calendar?google=off`, 303);
  const state = newToken();
  const headers = new Headers({ location: authUrl(google, state) });
  headers.append("set-cookie", `${STATE_COOKIE}=${state}; Path=/pro/calendar/google; Max-Age=600; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 303, headers });
}
