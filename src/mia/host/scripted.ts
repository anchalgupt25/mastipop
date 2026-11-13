// A scripted Mia for tests, local development without an API key, and preview builds:
// she asks the next question exactly as flow 02 words it, and "finds" two example venues.
// Never used when MIA_PROVIDER is unset in production (see src/server/intake-chat.ts).
import type { ModelOutput, ModelProvider, RoleTask } from "../index";

export class ScriptedHostMia implements ModelProvider {
  async complete(req: { roleTask: RoleTask; input: unknown }): Promise<ModelOutput> {
    const input = req.input as { messages: { role: string; content: unknown }[] };
    if (req.roleTask === "host.venue_search") {
      const urls = ["https://example.com/venues/central-park-picnic", "https://example.com/venues/community-room"];
      return {
        text: JSON.stringify({
          venues: [
            { name: "Central Park picnic area (example)", type: "park", area: "Fremont", phone: "(510) 555-0100", booking_link: null, indoor_outdoor: "outdoor", notes: "Example venue for testing", source_url: urls[0] },
            { name: "Community room (example)", type: "community_room", area: "Fremont", phone: null, booking_link: "https://example.com/book", indoor_outdoor: "indoor", notes: "Example venue for testing", source_url: urls[1] },
          ],
        }),
        stopReason: "end_turn",
        content: [{ type: "web_search_tool_result", tool_use_id: "x", content: urls.map((url) => ({ type: "web_search_result", url, title: "Example", encrypted_content: "", page_age: null })) }],
      };
    }
    if (req.roleTask === "host.activity_idea") {
      const text = JSON.stringify({ name: "Build a story den (example)", description: "Kids build a blanket fort reading den and decorate it with theme cut-outs." });
      return { text, stopReason: "end_turn", content: [{ type: "text", text }] };
    }
    const last = [...input.messages].reverse().find((m) => m.role === "user" && typeof m.content === "string");
    const question = String(last?.content ?? "").match(/<next_step[^>]*>([\s\S]*?)<\/next_step>/)?.[1] ?? "Tell me a little about the party.";
    return { text: `Thanks. ${question}`, stopReason: "end_turn", content: [{ type: "text", text: `Thanks. ${question}` }] };
  }
}
