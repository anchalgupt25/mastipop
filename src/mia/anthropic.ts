// The Claude provider behind callModel. Only src/mia names models or loads the SDK.
// Sonnet and Opus calls opt into Anthropic's server-side refusal fallback, so a declined
// message is answered by another model instead of failing.
import Anthropic from "@anthropic-ai/sdk";
import type { ChatRequest, ModelOutput, ModelProvider, RoleTask } from "./index";

/** $ per million tokens (input, output, cache read). Checked Nov 2026; update with the pricing page. */
const PRICES: Record<string, { in: number; out: number; cacheRead: number }> = {
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1 },
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01 },
};

const WITH_FALLBACK = new Set(["claude-sonnet-5-5", "claude-opus-5-5"]);

export class AnthropicProvider implements ModelProvider {
  private client: Anthropic;
  constructor(apiKey = process.env.ANTHROPIC_API_KEY) {
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set (see .env.example)");
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  }

  async complete(req: { roleTask: RoleTask; modelId: string; effort: string | null; input: unknown }): Promise<ModelOutput> {
    const input = req.input as ChatRequest;
    const fallback = WITH_FALLBACK.has(req.modelId);
    const response = await this.client.beta.messages.create({
      model: req.modelId,
      max_tokens: input.maxTokens ?? 2000,
      // The fixed instructions are the same every turn, so they're cached.
      system: [{ type: "text", text: input.system, cache_control: { type: "ephemeral" } }],
      messages: input.messages as Anthropic.Beta.BetaMessageParam[],
      ...(input.tools ? { tools: input.tools as Anthropic.Beta.BetaToolUnion[] } : {}),
      output_config: {
        ...(req.effort ? { effort: req.effort as "low" | "medium" | "high" } : {}),
        ...(input.outputSchema ? { format: { type: "json_schema" as const, schema: input.outputSchema } } : {}),
      },
      ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });

    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    const u = response.usage;
    const price = PRICES[response.model] ?? PRICES[req.modelId];
    const costCents = price
      ? ((u.input_tokens * price.in + (u.cache_creation_input_tokens ?? 0) * price.in * 1.25 + (u.cache_read_input_tokens ?? 0) * price.cacheRead + u.output_tokens * price.out) / 1_000_000) * 100
      : undefined;
    return {
      text,
      content: response.content,
      stopReason: response.stop_reason ?? undefined,
      tokensIn: u.input_tokens,
      tokensOut: u.output_tokens,
      costCents: costCents === undefined ? undefined : Math.round(costCents * 100) / 100,
      servedBy: response.model,
    };
  }
}
