// pnpm eval                          → every suite
// pnpm eval --suite host_extraction  → one suite
// Prints a table of suites. Scoring against Mia starts in slice 2; until then
// each suite shows "no scorer yet" and the run checks the case files are valid.
import { join } from "node:path";
import { loadSuites } from "./lib";

const only = process.argv.includes("--suite") ? process.argv[process.argv.indexOf("--suite") + 1] : undefined;
const suites = loadSuites(join(import.meta.dirname, ".")).filter((s) => !only || s.name === only);

if (only && suites.length === 0) {
  console.error(`No suite named "${only}".`);
  process.exit(1);
}

console.table(suites.map((s) => ({ suite: s.name, cases: s.cases.length, score: "no scorer yet", threshold: "—" })));
console.log(`${suites.reduce((n, s) => n + s.cases.length, 0)} cases in ${suites.length} suites. All case files are valid.`);
