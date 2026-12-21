// callModel is the only door to a model; every call is logged.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { callModel, FakeModelProvider, MemoryModelLog, defaultModelConfig } from "@/mia";

describe("callModel(role, task, input)", () => {
  it("routes to the configured model and logs the call", async () => {
    const log = new MemoryModelLog();
    const provider = new FakeModelProvider({ "vendor.classify": { text: '{"intent":"available","confidence":0.9}' } });
    const out = await callModel("vendor", "classify", { text: "yes I can do" }, { provider, log });
    expect(out.text).toContain("available");
    expect(log.rows).toHaveLength(1);
    expect(log.rows[0]).toMatchObject({ role: "vendor", task: "classify", model: defaultModelConfig["vendor.classify"].modelId });
    expect(log.rows[0].inputHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects an unknown role or task", async () => {
    const deps = { provider: new FakeModelProvider({}), log: new MemoryModelLog() };
    // @ts-expect-error unknown role.task is a type error too
    await expect(callModel("vendor", "approve", {}, deps)).rejects.toThrow(/unknown/);
  });

  it("logs failed calls as well", async () => {
    const log = new MemoryModelLog();
    const provider = new FakeModelProvider({ "host.chat": new Error("timeout") });
    await expect(callModel("host", "chat", {}, { provider, log })).rejects.toThrow("timeout");
    expect(log.rows[0]).toMatchObject({ role: "host", task: "chat", passedValidation: false });
  });

  it("knows every role.task in docs/mia-agent-spec.md", () => {
    expect(Object.keys(defaultModelConfig).sort()).toEqual(
      ["host.activity_idea", "host.chat", "host.venue_search", "offline.evals_judge", "photo.rank", "photo.tag", "quote.changes", "quote.match", "source.extract", "vendor.chat", "vendor.classify"].sort(),
    );
  });
});

describe("nothing outside src/mia names a model or loads the Anthropic SDK", () => {
  const files = walk(join(__dirname, "../../src")).filter((f) => !f.includes(join("src", "mia")));
  it.each(files)("%s", (file) => {
    const text = readFileSync(file, "utf8");
    expect(text).not.toMatch(/@anthropic-ai\/sdk/);
    expect(text).not.toMatch(/claude-(opus|sonnet|haiku|fable)/i);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}
