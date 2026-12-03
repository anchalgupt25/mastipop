// GET /api/health: is the site configured and can it reach its database?
// Reports categories and setting names only; no addresses, keys, passwords or values.
import { connection } from "next/server";
import { sql } from "drizzle-orm";
import { serverDb } from "@/server/db";
import { classifyDbError, settingsStatus, twilioCheck, type DbStatus } from "@/server/health";

export async function GET() {
  await connection();
  let db: DbStatus = "ok";
  if (!process.env.DATABASE_URL) db = "not_configured";
  else {
    try {
      await serverDb().execute(sql`select 1 from waitlist limit 1`);
    } catch (err) {
      db = classifyDbError(err);
      console.error("health: database check failed", db, (err as { code?: string }).code);
    }
  }
  const email = process.env.SEND_MODE === "live" ? (process.env.RESEND_API_KEY && process.env.EMAIL_FROM ? "live" : "live_missing_settings") : "log";
  return Response.json({ ok: db === "ok", db, email, settings: settingsStatus(), twilio: await twilioCheck() }, { status: db === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } });
}
