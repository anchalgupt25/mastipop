// Ready-made messages for the New pros board (config/pro-review-presets.json). Each goes out as its own
// approved WhatsApp template (pro_ask_<id>), so the founder can always reach a pro on WhatsApp.
import { z } from "zod";
import raw from "../../config/pro-review-presets.json";

const Preset = z.object({ id: z.string().regex(/^[a-z_]+$/), label: z.string().min(1), text: z.string().min(1).max(300) });
export type Preset = z.infer<typeof Preset>;

export const PRESETS: Preset[] = z
  .object({ presets: z.array(Preset).min(1) })
  .parse(raw)
  .presets;

export function presetById(id: string): Preset | null {
  return PRESETS.find((p) => p.id === id) ?? null;
}

/** The WhatsApp template name for a preset. */
export const presetTemplate = (id: string) => `pro_ask_${id}`;
