// callModel(role, task, input): the only door to a language model.
// Nothing outside src/mia names a model or loads a model SDK (a unit test enforces this).
// Slice 0 ships the fake provider; the Claude provider arrives in slice 2.
import { createHash } from "node:crypto";
import type { Database } from "@/db";
import { modelCalls } from "@/db/schema";

/** Starting models per role.task, from docs/mia-agent-spec.md. Overridable per row in model_config. */
export const defaultModelConfig = {
  "host.chat": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: "low" },
  "vendor.chat": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: "low" },
  "vendor.classify": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "photo.tag": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "photo.rank": { provider: "anthropic", modelId: "claude-haiku-5-5", effort: null },
  "source.extract": { provider: "anthropic", modelId: "claude-sonnet-5-5", effort: null },
  "offline.evals_judge": { provider: "anthropic", modelId: "claude-opus-5-5", effort: null },
} as const;

export type RoleTask = keyof typeof defaultModelConfig;
type RoleOf<T> = T extends `${infer R}.${string}` ? R : never;
export type Role = RoleOf<RoleTask>;
export type TaskOf<R extends Role> = Extract<RoleTask, `${R}.${string}`> extends `${R}.${infer T}` ? T : never;

export interface ModelOutput {
  text: string;
  tokensIn?: number;
  tokensOut?: number;
  costCents?: number;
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

/** Scripted answers per role.task, for tests and local dev. An Error value makes the call fail. */
export class FakeModelProvider implements ModelProvider {
  constructor(private script: Partial<Record<RoleTask, ModelOutput | Error>>) {}
  async complete(req: { roleTask: RoleTask }): Promise<ModelOutput> {
    const answer = this.script[req.roleTask];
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
      model: settings.modelId,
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
