// One vendor onboarding turn with Mia: she may call tools, code runs them, and her reply passes the
// output checker (retried once with the reason) or is replaced by a safe fallback plus an ops flag.
import type { VendorStep } from "@/vendor/steps";
import { callModel, type ModelLog, type ModelProvider } from "../index";
import { checkOutput } from "../output-check";
import { VENDOR_SYSTEM_PROMPT, VENDOR_TOOLS, vendorTurnContext } from "./prompt";

export const VENDOR_FALLBACK_REPLY = "Let me check and come back to you.";
const MAX_CALLS = 6;

type ToolResult = Record<string, unknown> & { ok?: boolean };

export interface VendorToolHandlers {
  save_vendor_field: (input: { field: string; value: unknown }) => Promise<ToolResult>;
  propose_rate_card: (input: { packages: Record<string, unknown>[] }) => Promise<ToolResult>;
  escalate_to_ops: (input: { reason: string; summary?: string }) => Promise<ToolResult>;
}

export interface VendorTurnInput {
  /** The vendor's own draft (vendor view): what the checker may let Mia repeat. */
  profile: Record<string, unknown>;
  step: VendorStep;
  firstName: string | null;
  history: { role: "user" | "assistant"; content: string }[];
  userText: string;
  tools: VendorToolHandlers;
}

export interface VendorTurnResult {
  reply: string;
  blocked: boolean;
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

export async function runVendorTurn(deps: { provider: ModelProvider; log: ModelLog }, input: VendorTurnInput): Promise<VendorTurnResult> {
  const results: { name: string; result: ToolResult }[] = [];
  const resultTexts: string[] = [];
  const messages: unknown[] = [
    ...input.history.map((m) => ({ role: m.role, content: m.role === "user" ? `<user_content source="vendor">${escapeTags(m.content)}</user_content>` : m.content })),
    { role: "user", content: `${vendorTurnContext(input.profile, input.step, input.firstName)}\n<user_content source="vendor">${escapeTags(input.userText)}</user_content>` },
  ];

  let calls = 0;
  let retried = false;
  while (calls < MAX_CALLS) {
    calls++;
    const out = await callModel("vendor", "chat", { system: VENDOR_SYSTEM_PROMPT, messages, tools: VENDOR_TOOLS, maxTokens: 1500 }, deps);
    const content = (out.content ?? [{ type: "text", text: out.text }]) as Block[];
    const toolUses = content.filter((b) => b.type === "tool_use");

    if (out.stopReason === "tool_use" && toolUses.length > 0) {
      messages.push({ role: "assistant", content });
      const toolResults = [];
      for (const t of toolUses) {
        const result = await runTool(input.tools, t.name ?? "", t.input);
        results.push({ name: t.name ?? "", result });
        resultTexts.push(JSON.stringify(result));
        toolResults.push({ type: "tool_result", tool_use_id: t.id, content: JSON.stringify(result), ...(result.ok === false ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: toolResults });
      continue;
    }

    const text = out.text.trim();
    const check = checkOutput(text, { toolResults: resultTexts, brief: input.profile });
    if (check.ok && text) return { reply: text, blocked: false, toolResults: results };
    if (retried) {
      await input.tools.escalate_to_ops({ reason: `output check blocked Mia twice: ${check.ok ? "empty reply" : check.reason}`, summary: input.userText.slice(0, 200) });
      return { reply: VENDOR_FALLBACK_REPLY, blocked: true, toolResults: results };
    }
    retried = true;
    messages.push({ role: "assistant", content: text || "(no reply)" });
    messages.push({
      role: "user",
      content: `<operator_note>Your last reply can't be sent: ${check.ok ? "it was empty" : check.reason}. Reply again without it, and ask the next question.</operator_note>`,
    });
  }

  await input.tools.escalate_to_ops({ reason: "Mia used too many tool rounds in one turn", summary: input.userText.slice(0, 200) });
  return { reply: VENDOR_FALLBACK_REPLY, blocked: true, toolResults: results };
}

async function runTool(tools: VendorToolHandlers, name: string, rawInput: unknown): Promise<ToolResult> {
  try {
    const i = (rawInput ?? {}) as never;
    switch (name) {
      case "save_vendor_field":
        return await tools.save_vendor_field(i);
      case "propose_rate_card":
        return await tools.propose_rate_card(i);
      case "escalate_to_ops":
        return await tools.escalate_to_ops(i);
      default:
        return { ok: false, reason: `unknown tool ${name}` };
    }
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "tool failed" };
  }
}
