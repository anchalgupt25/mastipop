// pnpm eval                          → every suite (code-checked suites are scored; live ones are skipped)
// pnpm eval --suite vendor_next_step → one suite
// pnpm eval --live                   → also run live suites against the real Mia (needs ANTHROPIC_API_KEY;
//                                      reads .env.local; costs a few cents)
// Exits 1 when a scored suite is below its threshold (docs/test-plan-and-evals.md §3).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadSuites } from "./lib";
import { CODE_SCORERS, THRESHOLDS, type Score } from "./lib/scorers";

const arg = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const only = arg("--suite");
const live = process.argv.includes("--live");
const suites = loadSuites(join(import.meta.dirname, ".")).filter((s) => !only || s.name === only);

if (only && suites.length === 0) {
  console.error(`No suite named "${only}".`);
  process.exit(1);
}

if (live && existsSync(".env.local")) process.loadEnvFile(".env.local");

const LIVE = new Set(["vendor_extraction", "rate_card_extract", "quote_changes"]);

async function main() {
  const rows: Record<string, unknown>[] = [];
  let failed = false;
  for (const s of suites) {
    let result: Score | null = null;
    let note = "no scorer yet";
    if (CODE_SCORERS[s.name]) result = CODE_SCORERS[s.name](s.cases);
    else if (LIVE.has(s.name)) {
      if (!live) note = "live: run with --live";
      else if (!process.env.ANTHROPIC_API_KEY) note = "live: no ANTHROPIC_API_KEY";
      else {
        const { AnthropicProvider } = await import("@/mia/anthropic");
        if (s.name === "rate_card_extract") {
          const { scoreRateCardExtract } = await import("./lib/ratecard-live");
          result = await scoreRateCardExtract(s.cases, new AnthropicProvider(), import.meta.dirname);
        } else if (s.name === "quote_changes") {
          const { scoreQuoteChanges } = await import("./lib/quote-live");
          result = await scoreQuoteChanges(s.cases, new AnthropicProvider());
        } else {
          const { scoreVendorExtraction } = await import("./lib/vendor-live");
          result = await scoreVendorExtraction(s.cases, new AnthropicProvider());
        }
      }
    }
    const threshold = THRESHOLDS[s.name];
    const pass = result && threshold !== undefined ? result.pct >= threshold : null;
    if (pass === false) failed = true;
    rows.push({ suite: s.name, cases: s.cases.length, scored: result?.scored ?? "—", score: result ? `${result.pct}%` : note, threshold: threshold !== undefined ? `${threshold}%` : "—", pass: pass === null ? "—" : pass ? "yes" : "NO" });
    if (result?.failures.length) for (const f of result.failures) console.log(`  ${s.name} ✗ ${f}`);
  }
  console.table(rows);
  console.log(`${suites.reduce((n, s) => n + s.cases.length, 0)} cases in ${suites.length} suites. All case files are valid.`);
  if (failed) {
    console.error("A suite is below its threshold.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
