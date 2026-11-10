// Email, SMS and WhatsApp senders. Hard rule 9: nothing real leaves a dev or
// test build. Everything goes to an outbox (the `messages` table or memory)
// unless SEND_MODE=live in production. Live senders arrive with their slices
// (email in slice 1, SMS codes in slice 2, WhatsApp in slice 4).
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

export function createSenders(opts: { mode: SendMode; outbox: Outbox; testDataRules?: boolean }): Senders {
  if (opts.mode === "live") {
    throw new Error("live senders are not configured yet; they arrive with slice 1 (email), 2 (SMS) and 4 (WhatsApp)");
  }
  const make =
    (channel: Channel): Send =>
    async (m) => {
      if (opts.testDataRules) checkTestData(channel, m.to);
      await opts.outbox.record({ ...m, channel, mode: "log" });
    };
  return { email: make("email"), sms: make("sms"), whatsapp: make("whatsapp") };
}
