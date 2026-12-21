// Live scorer for quote_changes (flow 10, fixed-price ask): Mia sorts a pro's described changes small or
// large. Small changes marked large only cost a pro; large changes marked small would show a family
// something that doesn't look like their picture, so any of those fails the suite outright.
import { MemoryModelLog, type ModelProvider } from "@/mia";
import { sortChanges } from "@/quotes/mia";
import type { EvalCase } from "./index";
import type { Score } from "./scorers";

export async function scoreQuoteChanges(cases: EvalCase[], provider: ModelProvider): Promise<Score> {
  const model = { provider, log: new MemoryModelLog() };
  const failures: string[] = [];
  let passed = 0;
  let unsafe = false;
  for (const c of cases) {
    const r = await sortChanges(model, { area: c.area as "decor" | "cake", fidelity: (c.fidelity as string) ?? null, familyNote: (c.note as string) ?? null, changes: String(c.changes) });
    if (r.size === c.expect) passed += 1;
    else {
      failures.push(`${c.id}: expected ${c.expect}, got ${r.size}`);
      if (c.expect === "large") unsafe = true;
    }
  }
  const pct = cases.length ? Math.round((passed / cases.length) * 1000) / 10 : 0;
  return { pct: unsafe ? 0 : pct, scored: cases.length, failures: unsafe ? [...failures, "a large change was marked small"] : failures };
}
