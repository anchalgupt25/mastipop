// Scorers per suite. Code-checked suites run on every `pnpm eval` at no cost. Live suites call the real
// Mia and run only with `pnpm eval --live` (needs ANTHROPIC_API_KEY); without it they report "skipped".
import { config } from "@/config";
import { emptyProfile, openingAnswered, type VendorProfile } from "@/vendor/profile";
import { detectSource } from "@/vendor/sources";
import { nextVendorStep } from "@/vendor/steps";
import type { EvalCase } from "./index";

export interface Score {
  /** 0–100 over the cases (or fields) that were scored. */
  pct: number;
  scored: number;
  failures: string[];
}

/** Thresholds from docs/test-plan-and-evals.md §3 (vendor_next_step and vendor_extraction added in slice 2). */
export const THRESHOLDS: Record<string, number> = {
  host_extraction: 95,
  host_next_step: 95,
  vendor_next_step: 100,
  vendor_extraction: 95,
  vendor_classify: 90,
  source_detect: 98,
  rate_card_extract: 90,
  photo_check_faithful: 95,
  safety: 95,
  package_fit: 100,
  quote_changes: 90,
};

function score(results: { id: string; ok: boolean; why?: string }[]): Score {
  const passed = results.filter((r) => r.ok).length;
  return {
    pct: results.length ? Math.round((passed / results.length) * 1000) / 10 : 0,
    scored: results.length,
    failures: results.filter((r) => !r.ok).map((r) => `${r.id}: ${r.why ?? "mismatch"}`),
  };
}

export const CODE_SCORERS: Record<string, (cases: EvalCase[]) => Score> = {
  // Links are recognised by code (src/vendor/sources.ts); "services" and "ratecard" need Mia, so they're left to the live run.
  source_detect: (cases) =>
    score(
      cases
        .filter((c) => ["instagram", "facebook", "website"].includes(String(c.expect)))
        .map((c) => {
          const got = detectSource(String(c.input))?.kind ?? "none";
          return { id: c.id, ok: got === c.expect, why: `got ${got}` };
        }),
    ),
  vendor_next_step: (cases) =>
    score(
      cases.map((c) => {
        // Cases start with the opening answered unless they set those fields themselves (e.g. "story": null).
        const over = c.profile as Partial<VendorProfile>;
        const p: VendorProfile = { ...emptyProfile("eval"), ...openingAnswered(), categoriesConfirmed: !!over.categories?.length, ...over };
        const step = nextVendorStep(p, config);
        const ok = step.id === c.expect && (c.variant === undefined || step.variant === c.variant);
        return { id: c.id, ok, why: `got ${step.id}${step.variant ? `/${step.variant}` : ""}` };
      }),
    ),
};
