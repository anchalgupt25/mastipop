"use server";
// Server actions for a pro's quote request (flow 10). Anyone can call these, so each one checks the
// pro's session and that the request was sent to them. Commitments are taps; nothing here is typed in.
import { cookies } from "next/headers";
import { config } from "@/config";
import { vendorFromSession } from "@/auth/vendor";
import type { QuoteItemInput } from "@/quotes/rules";
import { serverDb } from "@/server/db";
import { quoteMia } from "@/server/quote-mia";
import { confirmQuote, declineQuote, proQuote, submitQuote, type ProQuoteView, type QuoteResult } from "@/server/quotes";
import { serverSenders } from "@/server/senders";
import { sampleProsAllowed } from "@/server/package";
import { systemClock } from "@/time";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const deps = () => ({ db: serverDb(), clock: systemClock, config, send: serverSenders(serverDb()), includeSample: sampleProsAllowed(), ...quoteMia(serverDb()) });

async function vendor(): Promise<string | null> {
  return vendorFromSession({ db: serverDb(), clock: systemClock, config }, (await cookies()).get("mp_vendor")?.value);
}

export async function loadQuote(id: string): Promise<ProQuoteView | "signin" | null> {
  const v = await vendor();
  if (!v) return "signin";
  if (!UUID.test(String(id))) return null;
  return proQuote(deps(), v, id);
}

export async function sendQuote(input: { requestId: string; version: number; items: QuoteItemInput[] }): Promise<QuoteResult> {
  const v = await vendor();
  if (!v) return { ok: false, reason: "Please sign in again." };
  if (!UUID.test(String(input?.requestId)) || !Number.isInteger(input?.version) || !Array.isArray(input?.items)) return { ok: false, reason: "Please reload and try again." };
  return submitQuote(deps(), v, { requestId: input.requestId, version: input.version, items: input.items.slice(0, 6) });
}

/** "Yes, it all works" or "No, it doesn't work": the pro's commitment, by tap (hard rule 3). */
export async function confirmMyQuote(input: { requestId: string; version: number; works: boolean }): Promise<QuoteResult> {
  const v = await vendor();
  if (!v) return { ok: false, reason: "Please sign in again." };
  if (!UUID.test(String(input?.requestId)) || !Number.isInteger(input?.version) || typeof input?.works !== "boolean") return { ok: false, reason: "Please reload and try again." };
  return confirmQuote(deps(), v, input);
}

export async function passOnQuote(input: { requestId: string; version: number; reason: "busy" | "not_for_me" }): Promise<QuoteResult> {
  const v = await vendor();
  if (!v) return { ok: false, reason: "Please sign in again." };
  if (!UUID.test(String(input?.requestId)) || !Number.isInteger(input?.version) || !["busy", "not_for_me"].includes(input?.reason)) return { ok: false, reason: "Please reload and try again." };
  return declineQuote(deps(), v, input);
}
