// Turns a database error into a short, safe label for /api/health.
// Never includes the connection address, user or password.
export type DbStatus = "ok" | "not_configured" | "bad_url" | "auth_failed" | "host_not_found" | "unreachable" | "missing_tables" | "error";

export function classifyDbError(err: unknown): DbStatus {
  const e = err as { code?: string; message?: string; cause?: { code?: string } };
  const code = e?.code ?? e?.cause?.code ?? "";
  const msg = String(e?.message ?? "");
  if (code === "28P01" || code === "28000" || /password authentication failed|tenant or user not found/i.test(msg)) return "auth_failed";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "host_not_found";
  if (["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "CONNECT_TIMEOUT"].includes(code)) return "unreachable";
  if (code === "42P01") return "missing_tables";
  if (code === "ERR_INVALID_URL" || /invalid url/i.test(msg)) return "bad_url";
  return "error";
}

type Env = Record<string, string | undefined>;

/** What the pro sign-up page needs before it can open (photos, Mia, sign-in). */
const PRO_SIGNUP = ["AUTH_SECRET", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY"] as const;
const MIN_LENGTH: Record<string, number> = { AUTH_SECRET: 32, CRON_SECRET: 32 };
const SMS_CODES = ["TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_VERIFY_SERVICE_SID"];

const isSet = (env: Env, name: string) => (env[name]?.trim() ?? "") !== "";
const tooShort = (env: Env, name: string) => isSet(env, name) && (env[name]!.trim().length < (MIN_LENGTH[name] ?? 0));

/**
 * Which settings are present, by name only. Never returns a value, a length or a prefix,
 * so it is safe on a public page.
 */
export function settingsStatus(env: Env = process.env) {
  const missing = PRO_SIGNUP.filter((n) => !isSet(env, n));
  const too_short = PRO_SIGNUP.filter((n) => tooShort(env, n));
  return {
    pro_signup: missing.length || too_short.length ? ("not_ready" as const) : ("ready" as const),
    missing,
    too_short,
    sms_codes: SMS_CODES.every((n) => isSet(env, n)) ? ("set" as const) : ("missing" as const),
    timers: !isSet(env, "CRON_SECRET") ? ("missing" as const) : tooShort(env, "CRON_SECRET") ? ("too_short" as const) : ("set" as const),
    google_calendar: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "CALENDAR_TOKEN_KEY"].every((n) => isSet(env, n)) ? ("set" as const) : ("missing" as const),
  };
}

export type TwilioStatus = "ok" | "missing" | "auth_failed" | "service_not_found" | "unreachable" | "error";

/** Reads the Verify service (one GET, no text sent) to check the Twilio settings work together. */
export async function twilioCheck(env: Env = process.env, f: typeof fetch = fetch): Promise<TwilioStatus> {
  if (!SMS_CODES.every((n) => isSet(env, n))) return "missing";
  const auth = `Basic ${Buffer.from(`${env.TWILIO_API_KEY_SID!.trim()}:${env.TWILIO_API_KEY_SECRET!.trim()}`).toString("base64")}`;
  try {
    const res = await f(`https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID!.trim()}`, { method: "GET", headers: { Authorization: auth } });
    if (res.ok) return "ok";
    if (res.status === 401 || res.status === 403) return "auth_failed";
    if (res.status === 404) return "service_not_found";
    return "error";
  } catch {
    return "unreachable";
  }
}
