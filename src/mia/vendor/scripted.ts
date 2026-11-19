// A scripted Mia for the vendor app: tests, local development without an API key, and preview builds.
// She asks the next question as flow 05 words it, and tags each photo by its file hash (so every
// distinct file counts as its own setup). Never used unless MIA_PROVIDER=scripted.
import type { ModelOutput, ModelProvider, RoleTask } from "../index";

export class ScriptedVendorMia implements ModelProvider {
  async complete(req: { roleTask: RoleTask; input: unknown }): Promise<ModelOutput> {
    const input = req.input as { messages: { role: string; content: unknown }[] };
    if (req.roleTask === "photo.tag") {
      const text = JSON.stringify(input.messages[0]?.content ?? "");
      const sha = text.match(/sha256=\\?"([0-9a-f]{8})/)?.[1] ?? "unknown";
      const out = JSON.stringify({ setup: `setup ${sha}`, place: "unclear" });
      return { text: out, stopReason: "end_turn", content: [{ type: "text", text: out }] };
    }
    const last = [...input.messages].reverse().find((m) => m.role === "user" && typeof m.content === "string");
    const question = String(last?.content ?? "").match(/<next_step[^>]*>([\s\S]*?)<\/next_step>/)?.[1] ?? "Tell me a little about your work.";
    const text = `Thanks. ${question}`;
    return { text, stopReason: "end_turn", content: [{ type: "text", text }] };
  }
}
