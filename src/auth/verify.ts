// Who sends and checks vendor SMS codes. Live: Twilio Verify holds the code (we never store it).
// Log mode (dev, tests, previews): we make the code, keep only its keyed hash, and the SMS goes to the
// messages table, never to a phone (hard rule 9).
import type { Senders } from "@/adapters";

export interface SmsVerifier {
  /** Live verifiers return null: the code lives with the provider. Log verifiers return the code. */
  send(to: string, code: string | null): Promise<void>;
  /** Live: ask the provider. Log: undefined, meaning "compare against our stored hash". */
  check?(to: string, code: string): Promise<boolean>;
  holdsCode: boolean;
}

export function logSmsVerifier(send: Senders): SmsVerifier {
  return {
    holdsCode: false,
    async send(to, code) {
      await send.sms({ to, template: "signin_code", body: `${code} is your MastiPop code. Don't share it.` });
    },
  };
}

/** Twilio said no. `code` is Twilio's error number (e.g. 21608 trial, 20003 auth), null when it gave none. */
export class SmsProviderError extends Error {
  constructor(
    readonly status: number,
    readonly code: number | null,
    readonly reason: string,
  ) {
    super(`Twilio Verify refused (${status}${code ? `, ${code}` : ""})`);
  }
}

/** Twilio's message, with any phone number in it blanked out. */
const scrub = (s: string) => s.replace(/\+?\d[\d\s().-]{6,}\d/g, "[number]").slice(0, 200);

/** Twilio Verify over its REST API (https://www.twilio.com/docs/verify/api). Used only when SEND_MODE=live. */
export function twilioVerifier(opts: { accountSid: string; keySid: string; keySecret: string; serviceSid: string; fetch?: typeof fetch }): SmsVerifier {
  const f = opts.fetch ?? fetch;
  const auth = `Basic ${Buffer.from(`${opts.keySid}:${opts.keySecret}`).toString("base64")}`;
  const base = `https://verify.twilio.com/v2/Services/${opts.serviceSid}`;
  const post = async (path: string, body: Record<string, string>) => {
    const res = await f(`${base}${path}`, { method: "POST", headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
    if (!res.ok && res.status !== 404) {
      const err = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
      throw new SmsProviderError(res.status, typeof err.code === "number" ? err.code : null, scrub(String(err.message ?? "")));
    }
    return res.status === 404 ? null : ((await res.json()) as { status?: string });
  };
  return {
    holdsCode: true,
    async send(to) {
      await post("/Verifications", { To: to, Channel: "sms" });
    },
    async check(to, code) {
      const r = await post("/VerificationCheck", { To: to, Code: code });
      return r?.status === "approved";
    },
  };
}
