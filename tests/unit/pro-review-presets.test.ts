import { describe, expect, it } from "vitest";
import { PRESETS, presetById, presetTemplate } from "@/ops/presets";

describe("ready-made messages for new pros", () => {
  it("each has a unique id, a label and short text with no exclamation marks", () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.text.length).toBeLessThanOrEqual(300);
      expect(p.text).not.toContain("!");
    }
  });
  it("names its own WhatsApp template", () => {
    expect(presetTemplate("more_photos")).toBe("pro_ask_more_photos");
    expect(presetById("more_photos")?.label).toBe("More photos of their work");
    expect(presetById("nope")).toBeNull();
  });
});
