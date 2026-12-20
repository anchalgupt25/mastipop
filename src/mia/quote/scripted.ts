// A scripted Mia for the quote round (flow 10): tests, local development without an API key, and
// preview builds. quote.match picks each pro's simplest setup for the smaller size and the fullest for
// the full one (setups arrive simplest first); quote.changes calls a change "large" when it mentions a
// different layout, theme or colours, or leaving something out. Never used unless MIA_PROVIDER=scripted.
import type { ModelOutput, ModelProvider, RoleTask } from "../index";

const LARGE = /\b(different|whole|completely|totally|instead of the (arch|backdrop|theme)|no arch|without the|skip the|theme)\b/i;
const reply = (text: string): ModelOutput => ({ text, stopReason: "end_turn", content: [{ type: "text", text }] });

export class ScriptedQuoteMia implements ModelProvider {
  async complete(req: { roleTask: RoleTask; input: unknown }): Promise<ModelOutput> {
    const input = req.input as { messages: { role: string; content: unknown }[] };
    const content = input.messages[0]?.content;
    const text = typeof content === "string" ? content : ((content as { type: string; text?: string }[]) ?? []).map((b) => b.text ?? "").join("\n");
    if (req.roleTask === "quote.match") {
      const listing = JSON.parse(text.match(/<setups>([\s\S]*)<\/setups>/)?.[1] ?? "[]") as { pro: string; setups: { id: string }[] }[];
      const cake = /"cake"/.test(text.match(/Sizes to match:[^\n]*/)?.[0] ?? "");
      const pros = listing.map((p) => {
        const first = p.setups[0]?.id ?? null;
        const last = p.setups[p.setups.length - 1]?.id ?? null;
        return cake ? { pro: p.pro, cake: first } : { pro: p.pro, full: last, backdrop: p.setups.length > 1 ? first : null };
      });
      return reply(JSON.stringify({ pros }));
    }
    if (req.roleTask === "quote.changes") {
      const changes = text.match(/<pro_changes>([\s\S]*?)<\/pro_changes>/)?.[1]?.trim() ?? "";
      const size = LARGE.test(changes) ? "large" : "small";
      const words = changes.replace(/^(i will|i'll|we will|we'll)\s+/i, "").replace(/\.?$/, ".");
      return reply(JSON.stringify({ size, family_words: `One small change from our pro: ${words.charAt(0).toLowerCase()}${words.slice(1)}` }));
    }
    return reply("");
  }
}
