// Tags a work photo with what it shows (photo.tag), so code can tell when a vendor's photos are all of
// one setup (flow 05 step 5). A failed or skipped tag leaves setup empty; the photo then counts on its own.
import { callModel, type ModelLog, type ModelProvider } from "@/mia";

const SYSTEM = `You label a photo of a party vendor's past work for a marketplace. Say what kind of setup it shows, in 2 to 4 plain words (for example "balloon arch", "backdrop with props", "cake table", "face paint design", "slime table"), and whether it is indoor or outdoor. Describe the setup, not the people. If two photos show the same arrangement from different angles, they should get the same label.`;

const SCHEMA = {
  type: "object",
  properties: { setup: { type: "string" }, place: { type: "string", enum: ["indoor", "outdoor", "unclear"] } },
  required: ["setup", "place"],
  additionalProperties: false,
};

const TAGGABLE = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function tagPhoto(
  deps: { provider: ModelProvider; log: ModelLog },
  photo: { bytes: Uint8Array; contentType: string; sha256: string; category: string },
): Promise<{ setup: string; place: string } | null> {
  if (!TAGGABLE.has(photo.contentType) || photo.bytes.byteLength > MAX_BYTES) return null;
  try {
    const out = await callModel(
      "photo",
      "tag",
      {
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: photo.contentType, data: Buffer.from(photo.bytes).toString("base64") } },
              { type: "text", text: `<photo sha256="${photo.sha256}" category="${photo.category}">Label this photo.</photo>` },
            ],
          },
        ],
        outputSchema: SCHEMA,
        maxTokens: 100,
      },
      deps,
    );
    const parsed = JSON.parse(out.text) as { setup?: unknown; place?: unknown };
    if (typeof parsed.setup !== "string" || !parsed.setup.trim()) return null;
    return { setup: parsed.setup.trim().toLowerCase().slice(0, 40), place: typeof parsed.place === "string" ? parsed.place : "unclear" };
  } catch {
    return null;
  }
}
