// One host turn with Mia: she may call tools, code runs them, and her reply passes the
// output checker (retried once with the reason) or is replaced by a safe fallback.
import type { Step } from "@/intake/steps";
import { callModel, type ModelLog, type ModelProvider } from "../index";
import { checkOutput } from "../output-check";
import { HOST_SYSTEM_PROMPT, HOST_TOOLS, turnContext } from "./prompt";

export const FALLBACK_REPLY = "Let me check and come back to you.";
const MAX_CALLS = 6;

type ToolResult = Record<string, unknown>;

export interface HostToolHandlers {
  save_answer: (input: { field: string; value?: unknown; skip?: boolean }) => Promise<ToolResult & { ok: boolean }>;
  suggest_themes: (input: { occasion: "birthday" | "baby_shower" | "other"; age: number | null; loves: string[] }) => Promise<ToolResult>;
  find_venues: (input: { zip: string; indoor_outdoor: string; guests: number; time_of_day: string }) => Promise<ToolResult>;
  get_package_estimate: (input: { budget_cents: number | null; kids: number | null }) => Promise<ToolResult>;
  escalate_to_ops: (input: { reason: string; summary?: string }) => Promise<ToolResult>;
}

export interface HostTurnInput {
  brief: Record<string, unknown>;
  step: Step & { question: string };
  hostName?: string | null;
  /** Earlier turns, as plain {role, content: string} pairs (no tool details). */
  history: { role: "user" | "assistant"; content: string }[];
  userText: string;
  tools: HostToolHandlers;
}

export interface HostTurnResult {
  reply: string;
  blocked: boolean;
  /** Tool results from this turn, for the screen (theme cards, venue cards). */
  toolResults: { name: string; result: ToolResult }[];
}

interface Block {
  type: string;
  id?: string;
  name?: string;
  input?: unknown;
  text?: string;
}

const escapeTags = (s: string) => s.replace(/</g, "‹").replace(/>/g, "›");

export async function runHostTurn(deps: { provider: ModelProvider; log: ModelLog }, input: HostTurnInput): Promise<HostTurnResult> {
  const brief = { ...input.brief };
  const results: { name: string; result: ToolResult }[] = [];
  const resultTexts: string[] = [];
  const messages: unknown[] = [
    ...input.history.map((m) => ({ role: m.role, content: m.role === "user" ? `<user_content source="host">${escapeTags(m.content)}</user_content>` : m.content })),
    {
      role: "user",
      content: `${turnContext(brief, input.step, input.hostName ?? null)}\n<user_content source="host">${escapeTags(input.userText)}</user_content>`,
    },
  ];

  let calls = 0;
  let retried = false;
  while (calls < MAX_CALLS) {
    calls++;
    const out = await callModel("host", "chat", { system: HOST_SYSTEM_PROMPT, messages, tools: HOST_TOOLS, maxTokens: 1500 }, deps);
    const content = (out.content ?? [{ type: "text", text: out.text }]) as Block[];
    const toolUses = content.filter((b) => b.type === "tool_use");

    if (out.stopReason === "tool_use" && toolUses.length > 0) {
      messages.push({ role: "assistant", content });
      const toolResults = [];
      for (const t of toolUses) {
        const result = await runTool(input.tools, t.name ?? "", t.input);
        if (t.name === "save_answer" && result.ok) {
          const i = t.input as { field: string; value?: unknown };
          if (i.value !== undefined) brief[i.field] = i.value;
        }
        results.push({ name: t.name ?? "", result });
        resultTexts.push(JSON.stringify(result));
        toolResults.push({ type: "tool_result", tool_use_id: t.id, content: JSON.stringify(result), ...(result.ok === false ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: toolResults });
      continue;
    }

    const text = out.text.trim();
    const check = checkOutput(text, { toolResults: resultTexts, brief });
    if (check.ok && text) return { reply: text, blocked: false, toolResults: results };
    if (retried) {
      await input.tools.escalate_to_ops({ reason: `output check blocked Mia twice: ${check.ok ? "empty reply" : check.reason}`, summary: input.userText.slice(0, 200) });
      return { reply: FALLBACK_REPLY, blocked: true, toolResults: results };
    }
    retried = true;
    messages.push({ role: "assistant", content: text || "(no reply)" });
    messages.push({
      role: "user",
      content: `<operator_note>Your last reply can't be sent: ${check.ok ? "it was empty" : check.reason}. Reply again without it, and ask the next question.</operator_note>`,
    });
  }

  await input.tools.escalate_to_ops({ reason: "Mia used too many tool rounds in one turn", summary: input.userText.slice(0, 200) });
  return { reply: FALLBACK_REPLY, blocked: true, toolResults: results };
}

async function runTool(tools: HostToolHandlers, name: string, rawInput: unknown): Promise<ToolResult & { ok?: boolean }> {
  try {
    const i = (rawInput ?? {}) as never;
    switch (name) {
      case "save_answer":
        return await tools.save_answer(i);
      case "suggest_themes":
        return await tools.suggest_themes(i);
      case "find_venues":
        return await tools.find_venues(i);
      case "get_package_estimate":
        return await tools.get_package_estimate(i);
      case "escalate_to_ops":
        return await tools.escalate_to_ops(i);
      default:
        return { ok: false, reason: `unknown tool ${name}` };
    }
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "tool failed" };
  }
}
