// POST /api/jobs/run: called once a minute by Supabase pg_cron (via pg_net) with the CRON_SECRET.
// Runs every due timer (scheduled_jobs). Anyone else gets 401 and nothing runs.
import { connection } from "next/server";
import { config } from "@/config";
import { serverDb } from "@/server/db";
import { cronAuthorized, runDueJobs } from "@/server/jobs";
import { sampleProsAllowed } from "@/server/package";
import { quoteMia } from "@/server/quote-mia";
import { serverSenders } from "@/server/senders";
import { systemClock } from "@/time";

export async function POST(req: Request) {
  await connection();
  if (!cronAuthorized(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ ok: false }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const db = serverDb();
  const result = await runDueJobs({ db, clock: systemClock, config, send: serverSenders(db), includeSample: sampleProsAllowed(), ...quoteMia(db) });
  return Response.json({ ok: true, ...result }, { headers: { "cache-control": "no-store" } });
}
