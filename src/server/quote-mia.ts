import "server-only";
// Mia for the quote round (flow 10: quote.match and quote.changes): the real model, or the scripted one
// when MIA_PROVIDER=scripted (tests, local development, previews).
import type { Database } from "@/db";
import { DbModelLog, type ModelProvider } from "@/mia";
import { AnthropicProvider } from "@/mia/anthropic";
import { ScriptedQuoteMia } from "@/mia/quote/scripted";
import type { QuoteModel } from "@/quotes/mia";
import { vendorMedia } from "./vendor-onboarding";

let provider: ModelProvider | undefined;

export function quoteMia(db: Database): { model: QuoteModel; media: ReturnType<typeof vendorMedia> } {
  provider ??= process.env.MIA_PROVIDER === "scripted" ? new ScriptedQuoteMia() : new AnthropicProvider();
  return { model: { provider, log: new DbModelLog(db) }, media: vendorMedia() };
}
