// Eval suites: one JSONL file per suite in evals/. Scorers are added per suite
// as Mia's roles are built (from slice 2); until then a suite reports its case count.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface EvalCase {
  id: string;
  [key: string]: unknown;
}

export interface Suite {
  name: string;
  cases: EvalCase[];
}

export function parseSuite(name: string, text: string): Suite {
  const cases: EvalCase[] = [];
  const seen = new Set<string>();
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`${name}.jsonl line ${i + 1}: not valid JSON`);
    }
    const c = parsed as EvalCase;
    if (typeof c.id !== "string" || !c.id) throw new Error(`${name}.jsonl line ${i + 1}: missing "id"`);
    if (seen.has(c.id)) throw new Error(`${name}.jsonl line ${i + 1}: duplicate id "${c.id}"`);
    seen.add(c.id);
    cases.push(c);
  });
  return { name, cases };
}

export function loadSuites(dir: string): Suite[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .map((f) => parseSuite(f.replace(/\.jsonl$/, ""), readFileSync(join(dir, f), "utf8")));
}
