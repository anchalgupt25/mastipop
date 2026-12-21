# Evals

Starter cases (drafted by Claude) to grow from real data. One JSONL file per suite; see `../docs/test-plan-and-evals.md` for scorers and thresholds.

- Add a case for every bug or bad turn found in production review.
- Don't put real names, numbers or child photos here.
- `pnpm eval --suite host_extraction` runs one suite; `pnpm eval` runs all and prints a table.
- Code-checked suites (`source_detect` links, `vendor_next_step`) are scored on every run. Live suites (`vendor_extraction`, `rate_card_extract`) call the real Mia only with `pnpm eval --live` (reads `ANTHROPIC_API_KEY` from `.env.local`; a few cents per run). The run exits 1 when a scored suite is below its threshold.

Dates assume "today" is 2026-11-09 unless a case sets `today`.

Suites with starter files: host_extraction, host_next_step, package_fit, vendor_classify, source_detect, photo_check_faithful, safety, vendor_next_step, vendor_extraction. `rate_card_extract` reads the made-up flyers in `fixtures/rate_cards/` (swap in real ones, with the pro's OK, as they come). Still to add: host_listens_first, tone, no_invented_numbers (needs real conversations, see `../docs/test-plan-and-evals.md` §5).
