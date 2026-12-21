import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadSuites, parseSuite } from "../../evals/lib";

describe("eval runner", () => {
  it("loads every suite in evals/ and every case has a unique id", () => {
    const suites = loadSuites(join(__dirname, "../../evals"));
    expect(suites.map((s) => s.name).sort()).toEqual(
      ["host_extraction", "host_next_step", "package_fit", "photo_check_faithful", "quote_changes", "safety", "source_detect", "vendor_classify", "vendor_extraction", "vendor_next_step"].sort(),
    );
    for (const s of suites) {
      const ids = s.cases.map((c) => c.id);
      expect(new Set(ids).size, s.name).toBe(ids.length);
    }
  });

  it("rejects a broken line with its line number", () => {
    expect(() => parseSuite("x", '{"id":"A"}\nnot json\n')).toThrow(/line 2/);
  });

  it("rejects duplicate ids", () => {
    expect(() => parseSuite("x", '{"id":"A"}\n{"id":"A"}\n')).toThrow(/duplicate/);
  });
});
