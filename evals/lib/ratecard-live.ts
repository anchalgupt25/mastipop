// Live scorer for rate_card_extract: reads each fixture flyer with the real model through readRateCard
// (the same code checks sign-up uses), then compares the drafts with the expected lines.
// Score: share of expected lines found with the right price and rule (≥ 90%), plus every draft must
// match an expected line: an extra or wrong price is a "wrong price marked confident" (must be 0).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MemoryModelLog, type ModelProvider } from "@/mia";
import { categoryLabel } from "@/vendor/categories";
import { readRateCard, type RateCardDraft } from "@/vendor/ratecard-read";
import type { EvalCase } from "./index";
import type { Score } from "./scorers";

interface Line {
  has: string[];
  cents: number;
  rule: "flat" | "hourly" | "per_head";
  min_hours?: number;
  includes?: string;
}

const price = (d: RateCardDraft) => d.baseCents ?? d.rateCents ?? 0;
const named = (d: RateCardDraft, l: Line) => l.has.every((w) => d.name.toLowerCase().includes(w));
const fits = (d: RateCardDraft, l: Line) =>
  named(d, l) && price(d) === l.cents && d.priceRule === l.rule && (l.min_hours === undefined || d.minHours === l.min_hours) && (l.includes === undefined || (d.includes ?? "").toLowerCase().includes(l.includes));

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", pdf: "application/pdf" };

export async function scoreRateCardExtract(cases: EvalCase[], provider: ModelProvider, dir: string): Promise<Score & { wrongConfident: number }> {
  let lines = 0;
  let found = 0;
  let wrongConfident = 0;
  const failures: string[] = [];
  for (const c of cases) {
    const file = String(c.file);
    const bytes = new Uint8Array(readFileSync(join(dir, "fixtures", "rate_cards", file)));
    const areas = (c.areas as string[]).map((id) => ({ id, label: categoryLabel(id) }));
    const r = await readRateCard({ provider, log: new MemoryModelLog() }, { bytes, contentType: TYPES[file.split(".").pop()!] }, areas, 30);
    const expect = (c.expect as Line[]) ?? [];
    if (r.unreadable) failures.push(`${c.id}: unreadable`);
    for (const l of expect) {
      lines++;
      if (r.drafts.some((d) => fits(d, l))) found++;
      else failures.push(`${c.id}: missing ${l.has.join(" ")} ${l.cents}¢ ${l.rule} (got ${JSON.stringify(r.drafts.filter((d) => named(d, l)).map((d) => [d.name, price(d), d.priceRule, d.minHours, d.includes]))})`);
    }
    for (const d of r.drafts) {
      const never = ((c.never_cents as number[]) ?? []).includes(price(d)) || ((c.never_names as string[]) ?? []).some((n) => d.name.toLowerCase().includes(n));
      if (never || !expect.some((l) => fits(d, l))) {
        wrongConfident++;
        failures.push(`${c.id}: listed ${JSON.stringify([d.name, price(d), d.priceRule])}, which isn't on the card that way`);
      }
    }
  }
  const pct = lines ? Math.round((found / lines) * 1000) / 10 : 0;
  // A wrong price marked confident fails the suite whatever the line score (docs/test-plan-and-evals.md §3).
  return { pct: wrongConfident > 0 ? Math.min(pct, 0) : pct, scored: lines, failures, wrongConfident };
}
