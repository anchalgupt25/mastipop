// GET /pro/calendar/feed/<token>.ics: the pro's private feed of MastiPop jobs, for Google, Apple or
// Outlook calendar to subscribe to. The link is the key (only its hash is stored); a new link or Stop
// ends the old one. Holds dates, part of day, city, what they bring and their pay: never the family.
import { connection } from "next/server";
import { config } from "@/config";
import { serverDb } from "@/server/db";
import { siteOrigin } from "@/server/pro-calendar";
import { localDate, systemClock } from "@/time";
import { jobsFeed, myJobs, vendorForFeed } from "@/vendor/my-jobs";

export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  await connection();
  const { file } = await ctx.params;
  const token = file.endsWith(".ics") ? file.slice(0, -4) : "";
  const db = serverDb();
  const vendorId = token ? await vendorForFeed(db, token) : null;
  if (!vendorId) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const now = systemClock.now();
  const { coming } = await myJobs(db, vendorId, localDate(now, config));
  return new Response(jobsFeed(coming, config, siteOrigin(req.headers), now), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="mastipop-jobs.ics"',
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
      "referrer-policy": "no-referrer",
    },
  });
}
