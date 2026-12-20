// callModel(role, task, input): the only door to a language model.
// Nothing outside src/mia names a model or loads a model SDK (a unit test enforces this).
// Slice 0 ships the fake provider; the Claude provider arrives in slice 2.
import { createHash } from "node:crypto";
import type { Database } from "@/db";
import { modelCalls } from "@/db/schema";

/** Starting models per role.task, from docs/mia-agent-spec.md. Overridable per row in model_config. */
export const defaultModelConfig = {
  "host.chat": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: "low" },
  "host.venue_search": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: "low" },
  "host.activity_idea": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: "low" },
  "vendor.chat": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: "low" },
  "vendor.classify": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "photo.tag": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "photo.rank": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "source.extract": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: null },
  "quote.match": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: null },
  "quote.changes": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "offline.evals_judge": { provider: "anthropic", modelId: "claude-opus-5-5", effort: null },
} as const;

export type RoleTask = keyof typeof defaultModelConfig;
type RoleOf<T> = T extends `${infer R}.${string}` ? R : never;
export type Role = RoleOf<RoleTask>;
export type TaskOf<R extends Role> = Extract<RoleTask, `${R}.${string}`> extends `${R}.${infer T}` ? T : never;

export interface ModelOutput {
  /** All text blocks joined. */
  text: string;
  /** The raw content blocks (text, tool_use, server tool results…), for tool loops. */
  content?: unknown[];
  stopReason?: string;
  tokensIn?: number;
  tokensOut?: number;
  costCents?: number;
  /** The model that actually answered (differs when a refusal fallback ran). */
  servedBy?: string;
}

/** What chat-style tasks send. Messages and tools use the Anthropic shapes. */
export interface ChatRequest {
  system: string;
  messages: unknown[];
  tools?: unknown[];
  maxTokens?: number;
  /** JSON schema for structured output (output_config.format). */
  outputSchema?: Record<string, unknown>;
}

export interface ModelProvider {
  complete(req: { roleTask: RoleTask; modelId: string; effort: string | null; input: unknown }): Promise<ModelOutput>;
}

export interface ModelCallRow {
  role: string;
  task: string;
  model: string;
  inputHash: string;
  latencyMs: number;
  tokensIn?: number;
  tokensOut?: number;
  costCents?: number;
  passedValidation: boolean;
  error?: string;
}

export interface ModelLog {
  write(row: ModelCallRow): Promise<void>;
}

export class MemoryModelLog implements ModelLog {
  rows: ModelCallRow[] = [];
  async write(row: ModelCallRow) {
    this.rows.push(row);
  }
}

export class DbModelLog implements ModelLog {
  constructor(private db: Database) {}
  async write(row: ModelCallRow) {
    await this.db.insert(modelCalls).values(row);
  }
}

type Scripted = ModelOutput | Error;

/**
 * Scripted answers per role.task, for tests and local dev. A list is used in order (one per call);
 * an Error value makes that call fail. Every request is kept in `calls`.
 */
export class FakeModelProvider implements ModelProvider {
  calls: ChatRequest[] = [];
  private used: Partial<Record<RoleTask, number>> = {};
  constructor(private script: Partial<Record<RoleTask, Scripted | Scripted[]>>) {}
  async complete(req: { roleTask: RoleTask; input: unknown }): Promise<ModelOutput> {
    this.calls.push(structuredClone(req.input) as ChatRequest);
    const entry = this.script[req.roleTask];
    let answer: Scripted | undefined;
    if (Array.isArray(entry)) {
      const i = this.used[req.roleTask] ?? 0;
      this.used[req.roleTask] = i + 1;
      answer = entry[Math.min(i, entry.length - 1)];
    } else answer = entry;
    if (answer instanceof Error) throw answer;
    return answer ?? { text: "" };
  }
}

export async function callModel<R extends Role>(
  role: R,
  task: TaskOf<R>,
  input: unknown,
  deps: { provider: ModelProvider; log: ModelLog; config?: Partial<Record<RoleTask, { modelId: string; effort: string | null }>> },
): Promise<ModelOutput> {
  const roleTask = `${role}.${task}` as RoleTask;
  const settings = deps.config?.[roleTask] ?? defaultModelConfig[roleTask];
  if (!settings) throw new Error(`unknown role.task "${roleTask}"`);

  const inputHash = createHash("sha256").update(JSON.stringify(input ?? null)).digest("hex");
  const started = Date.now();
  try {
    const out = await deps.provider.complete({ roleTask, modelId: settings.modelId, effort: settings.effort, input });
    await deps.log.write({
      role,
      task,
      model: out.servedBy ?? settings.modelId,
      inputHash,
      latencyMs: Date.now() - started,
      tokensIn: out.tokensIn,
      tokensOut: out.tokensOut,
      costCents: out.costCents,
      passedValidation: true,
    });
    return out;
  } catch (err) {
    await deps.log.write({
      role,
      task,
      model: settings.modelId,
      inputHash,
      latencyMs: Date.now() - started,
      passedValidation: false,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
