# Build plan

> Status: DRAFT by Claude. **Founder to reconcile with the Grok "Alpha Build Plan & Tracker"** (https://mastipop-alpha-build-plan-and-tracker-4cj4.pages.grok.bot/), which Claude couldn't open, and keep one plan, this file, as the source of truth.

Thin end-to-end slices. Each one ships with its tests (see `CLAUDE.md` § Definition of done) before the next starts. Tell Claude Code: "Build slice N from docs/build-plan.md. Tests first."

| # | Slice | Done when | Depends on | Status |
|---|---|---|---|---|
| 0 | **Foundations**: scaffold Next.js + Supabase, CI (lint, typecheck, Vitest, Playwright), `config/business-rules.json` loader, money and time helpers, `transition()` + logs, fake adapters (clock, WhatsApp, SMS, email, model), seed script | unit tests for every worked example in `business-rules.md` pass; state-machine tests pass for all diagrams in `data-model.md` | — | ✅ done (accepted and merged Nov 10, PR #1). P10–P11 move to slice 7 (package builder); `pg_cron` hookup moves to slice 2 (first real timer) |
| 1 | **Waitlist site** (flow 01) | golden path 1 passes; LCP ≤ 2.5 s; deployed to the chosen domain | 0 | ✅ done (accepted and merged Nov 10, PR #2). Live at mastipop.com on Vercel Pro + Supabase `mastipop-prod` (US East). Still to do outside code: `mastipop-staging` for previews, Resend domain check, business email (§4) |
| 2 | **Vendor sign-in + chat onboarding, "I'll just tell you" path** (flows 05, 06) | a vendor completes P0 by chat alone; codes, sessions and lockout tested | 0 | ☐ |
| 3 | **Onboarding imports + pre-vetting + ops vendor approval** (flows 05, 09) | link, rate card and photos paths draft an editable profile; `source_detect` and `rate_card_extract` evals pass; founder approves in `/ops` | 2 | ☐ |
| 4 | **Sourcing + job offer** (flow 07, without photo check) | fake vendors get offers; reply window, reminder, next vendor, price too low and last call all pass with a fake clock; `vendor_classify` eval passes | 3 | ☐ |
| 5 | **Photo check round trip** (flow 07) | golden path 4 passes; `photo_check_faithful` eval passes | 4, 6 | ☐ |
| 6 | **Host intake chat** (flow 02) + `funnel_events` logging from the first intake (flow 09 § Host funnel) | `host_extraction` and `host_next_step` evals pass; resume works; every intake step writes a server-side funnel event with allow-listed fields only | 0 | ☐ |
| 7 | **Package builder + package screen + save by email** (flow 03) | pricing tests pass; package total from code only; `no_invented_numbers` = 100% | 6 | ☐ |
| 8 | **Hold → approve → confirm → book (manual payment) + My party + money ledger + Host funnel screen** (flows 03, 09) | golden path 3 passes; funnel acceptance criteria in flow 09 pass | 4, 7 | ☐ |
| 9 | **Booked job, change requests, party-week timers, payouts** (flow 08) | every timer fires correctly with a fake clock; Mark paid sends `payout_sent` | 8 | ☐ |
| 10 | **Invites + guest RSVP** (flow 04) | golden path 5 passes; address not in the response before RSVP | 8 | ☐ |
| 11 | **Pilot hardening**: Sentry, PostHog ad-hoc dashboards, daily review queue, live WhatsApp templates, real numbers behind `SEND_MODE=live` | one fake party end to end with test vendor numbers; founder dry run | 1–10 | ☐ |

Slices 2–5 (vendor) and 6–7 (host) can run in parallel once slice 0 is done.

## Start now (outside approvals take days to weeks)
Step-by-step instructions for each item: `docs/setup-accounts.md` (section numbers in brackets).
- [x] Mac tools: Homebrew, Node 24, pnpm, GitHub CLI signed in (§1), before the first push and slice 0
- [x] Docker Desktop (§2), before slice 0
- [ ] Domain mastipop.com with DNS access, auto-renew and lock (§3)
- [ ] Business email on mastipop.com (§4) ⏳
- [ ] Meta business portfolio + business verification (§5) ⏳ days to 2 weeks
- [ ] Twilio account, number and WhatsApp sender "MastiPop" (§6) ⏳, then submit the utility templates in `message-templates.md`
- [ ] Supabase `mastipop-staging` + `mastipop-prod` (§7), Vercel (§8), Resend with domain verified (§9), PostHog (§10): before slice 1
- [ ] Twilio Verify (§11) and Anthropic API with spend limits (§12): before slice 2
- [ ] Sentry (§13): by slice 11
- [ ] Meta developer app review for Instagram/Facebook login (§14): when convenient
- [ ] Lawyer: vendor agreement (non-solicit wording), pilot money flow by Zelle, cake resale (Class B) and Class A direct payment (open question R5)
- [ ] Curated list of ~30 South Bay venues with booking steps or phone (open question R6)
