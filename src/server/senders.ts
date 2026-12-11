import "server-only";
import { DbOutbox, createSenders, resendTransport, resolveSendMode, twilioSmsTransport, type Senders } from "@/adapters";
import type { Database } from "@/db";
import { CONTACT_EMAIL } from "@/site";

/** Senders for server code: log to the messages table, or Resend when SEND_MODE=live in production. */
export function serverSenders(db: Database): Senders {
  const mode = resolveSendMode();
  const outbox = new DbOutbox(db);
  if (mode === "log") return createSenders({ mode, outbox });
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("SEND_MODE=live needs RESEND_API_KEY and EMAIL_FROM");
  const { TWILIO_ACCOUNT_SID: accountSid, TWILIO_API_KEY_SID: apiKeySid, TWILIO_API_KEY_SECRET: apiKeySecret, TWILIO_SMS_FROM: smsFrom } = process.env;
  const liveSms = accountSid && apiKeySid && apiKeySecret && smsFrom ? twilioSmsTransport({ accountSid, apiKeySid, apiKeySecret, from: smsFrom }) : undefined;
  return createSenders({ mode, outbox, liveEmail: resendTransport({ apiKey, from, replyTo: CONTACT_EMAIL }), liveSms });
}
