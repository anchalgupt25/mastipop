# Evals

Starter cases (drafted by Claude) to grow from real data. One JSONL file per suite; see `../docs/test-plan-and-evals.md` for scorers and thresholds.

- Add a case for every bug or bad turn found in production review.
- Don't put real names, numbers or child photos here.
- `pnpm eval --suite host_extraction` runs one suite; `pnpm eval` runs all and prints a table.

Dates assume "today" is 2026-11-09 unless a case sets `today`.

Suites with starter files: host_extraction, host_next_step, package_fit, vendor_classify, source_detect, photo_check_faithful, safety. Still to add: host_listens_first, rate_card_extract, tone, no_invented_numbers (needs real conversations, see `../docs/test-plan-and-evals.md` §5).
