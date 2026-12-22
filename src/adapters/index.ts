// Email, SMS and WhatsApp senders. Hard rule 9: nothing real leaves a dev or
// test build. Everything goes to an outbox (the `messages` table or memory)
// unless SEND_MODE=live in production. Live email (Resend) is in from slice 1;
// SMS codes go through Twilio Verify; plain SMS and WhatsApp are held until they're set up.
import type { Database } from "@/db";
import { messages } from "@/db/schema";

export type SendMode = "log" | "live";
export type Channel = "email" | "sms" | "whatsapp";

export interface OutboundMessage {
  channel: Channel;
  to: string;
  template: string;
  subject?: string;
  body: string;
  /** Optional HTML version; `body` is always the plain-text version. */
  html?: string;
  mode: SendMode;
}

export function resolveSendMode(env: Record<string, string | undefined> = process.env): SendMode {
  const value = env.SEND_MODE ?? "log";
  if (value !== "log" && value !== "live") throw new Error(`SEND_MODE must be "log" or "live", got "${value}"`);
  if (value === "live") {
    if (env.VITEST || env.NODE_ENV === "test") throw new Error("SEND_MODE=live is never allowed in tests");
    if (env.NODE_ENV !== "production") throw new Error("SEND_MODE=live is only allowed in a production build");
  }
  return value;
}

export interface Outbox {
  record(m: OutboundMessage): Promise<void>;
}

/** In-memory outbox for unit tests. */
export class MemoryOutbox implements Outbox {
  items: OutboundMessage[] = [];
  async record(m: OutboundMessage) {
    this.items.push(m);
  }
}

/** Outbox that writes to the append-only `messages` table, so the founder can see what would have gone out. */
export class DbOutbox implements Outbox {
  constructor(private db: Database) {}
  async record(m: OutboundMessage) {
    await this.db.insert(messages).values({
      thread: `${m.channel}:${m.to}`,
      direction: "out",
      channel: m.channel,
      template: m.template,
      toAddress: m.to,
      subject: m.subject,
      body: m.body,
      mode: m.mode,
    });
  }
}

type Send = (m: Omit<OutboundMessage, "mode" | "channel">) => Promise<void>;
export interface Senders {
  email: Send;
  sms: Send;
  whatsapp: Send;
}

/** Test-data rule (test-plan §6): phone numbers only in the +1 555 range, emails only @example.com. */
function checkTestData(channel: Channel, to: string) {
  if (channel === "email" && !/@example\.com$/i.test(to)) throw new Error(`test emails must be @example.com, got ${to}`);
  if (channel !== "email" && !/^\+1555\d+$/.test(to)) throw new Error(`test phone numbers must be +1 555…, got ${to}`);
}

export type LiveEmail = (m: Omit<OutboundMessage, "mode" | "channel">) => Promise<void>;

export type LiveSms = (m: Omit<OutboundMessage, "mode" | "channel">) => Promise<void>;

export function createSenders(opts: { mode: SendMode; outbox: Outbox; testDataRules?: boolean; liveEmail?: LiveEmail; liveSms?: LiveSms }): Senders {
  if (opts.mode === "live" && !opts.liveEmail) {
    throw new Error("live email is not configured (RESEND_API_KEY and EMAIL_FROM)");
  }
  const logOnly =
    (channel: Channel): Send =>
    async (m) => {
      if (opts.testDataRules) checkTestData(channel, m.to);
      await opts.outbox.record({ ...m, channel, mode: "log" });
      // On the founder's laptop only: show what would have gone out, so codes can be read while testing.
      if (process.env.NODE_ENV === "development") console.info(`[${channel} not sent, dev build] to ${m.to}: ${m.subject ?? m.body.slice(0, 80)}`);
    };
  if (opts.mode === "log") return { email: logOnly("email"), sms: logOnly("sms"), whatsapp: logOnly("whatsapp") };

  // Texts need US registration (A2P 10DLC) and WhatsApp needs approved templates (slice 4). Until
  // then both are held in the messages table as not sent, so the founder can follow up by hand.
  const held =
    (channel: "sms" | "whatsapp"): Send =>
    async (m) => {
      await opts.outbox.record({ ...m, channel, mode: "log" });
      console.warn(`[${channel} held, not set up for live sending] template ${m.template}`);
    };
  return {
    email: async (m) => {
      await opts.liveEmail!(m);
      await opts.outbox.record({ ...m, channel: "email", mode: "live" });
    },
    // Sign-in codes go through Twilio Verify (src/auth/verify.ts), not here. Plain texts go live only
    // once a registered Twilio sending number is set (TWILIO_SMS_FROM); until then they're held.
    sms: opts.liveSms
      ? async (m) => {
          await opts.liveSms!(m);
          await opts.outbox.record({ ...m, channel: "sms", mode: "live" });
        }
      : held("sms"),
    whatsapp: held("whatsapp"),
  };
}

/** Resend refused an email. Carries only the HTTP status: Resend's body can echo the address. */
export class EmailProviderError extends Error {
  constructor(readonly status: number) {
    super(`Resend rejected the email (${status})`);
    this.name = "EmailProviderError";
  }
}

/** Sends email through Resend's HTTP API. Used only when SEND_MODE=live in production. */
export function resendTransport(opts: { apiKey: string; from: string; replyTo?: string; fetch?: typeof fetch }): LiveEmail {
  const doFetch = opts.fetch ?? fetch;
  return async (m) => {
    const res = await doFetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: opts.from, ...(opts.replyTo ? { reply_to: opts.replyTo } : {}), to: [m.to], subject: m.subject, text: m.body, ...(m.html ? { html: m.html } : {}), tags: [{ name: "template", value: m.template }] }),
    });
    if (!res.ok) throw new EmailProviderError(res.status);
  };
}

/** Sends a text through Twilio's Messages API with an API key. Used only when SEND_MODE=live and TWILIO_SMS_FROM is set. */
export function twilioSmsTransport(opts: { accountSid: string; apiKeySid: string; apiKeySecret: string; from: string; fetch?: typeof fetch }): LiveSms {
  const doFetch = opts.fetch ?? fetch;
  return async (m) => {
    const body = new URLSearchParams({ To: m.to, Body: m.body.slice(0, 1500) });
    if (opts.from.startsWith("MG")) body.set("MessagingServiceSid", opts.from);
    else body.set("From", opts.from);
    const res = await doFetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(opts.accountSid)}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${opts.apiKeySid}:${opts.apiKeySecret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!res.ok) throw new Error(`Twilio rejected the text (${res.status}): ${(await res.text()).slice(0, 200)}`);
  };
}
