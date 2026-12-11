# Build plan

> Status: DRAFT by Claude. **Founder to reconcile with the Grok "Alpha Build Plan & Tracker"** (https://mastipop-alpha-build-plan-and-tracker-4cj4.pages.grok.bot/), which Claude couldn't open, and keep one plan, this file, as the source of truth.

Thin end-to-end slices. Each one ships with its tests (see `CLAUDE.md` § Definition of done) before the next starts. Tell Claude Code: "Build slice N from docs/build-plan.md. Tests first."

| # | Slice | Done when | Depends on | Status |
|---|---|---|---|---|
| 0 | **Foundations**: scaffold Next.js + Supabase, CI (lint, typecheck, Vitest, Playwright), `config/business-rules.json` loader, money and time helpers, `transition()` + logs, fake adapters (clock, WhatsApp, SMS, email, model), seed script | unit tests for every worked example in `business-rules.md` pass; state-machine tests pass for all diagrams in `data-model.md` | — | ✅ done (accepted and merged Nov 10, PR #1). P10–P11 move to slice 7 (package builder); `pg_cron` hookup moves to slice 2 (first real timer) |
| 1 | **Waitlist site** (flow 01) | golden path 1 passes; LCP ≤ 2.5 s; deployed to the chosen domain | 0 | ✅ done (accepted and merged Nov 10, PR #2). Live at mastipop.com on Vercel Pro + Supabase `mastipop-prod` (US East). Still to do outside code: `mastipop-staging` for previews, Resend domain check, business email (§4) |
| 2 | **Vendor sign-in + chat onboarding, "I'll just tell you" path** (flows 05, 06) | a vendor completes P0 by chat alone; codes, sessions and lockout tested | 0 | 🟡 built Nov 18 on `slice-2-vendor-onboarding` (draft PR, branched from slice 6), waiting for founder acceptance and the security review. In: phone/email codes, device sessions, chat onboarding to Submit, rate card by chat (flat · tiered · per head · hourly), photos with own-work tick, baker permit and category asks, terms, pre-vetting report, one reminder timer. Not yet: `pg_cron` hookup for the reminder, live SMS keys (Twilio Verify), PostHog client events |
| 3 | **Onboarding imports + pre-vetting + ops vendor approval** (flows 05, 09) | link, rate card and photos paths draft an editable profile; `source_detect` and `rate_card_extract` evals pass; founder approves in `/ops`, starting with a **Page confirmed** tap for each shared link (`vendor_sources.owner_checked_at`, the report's first check) before ID | 2 | 🟡 part built Dec 3 on `slice-3-ops-review` (draft PR, on top of slice 8): New pros board with Approve · Decline · Ask for more · Page is theirs, the pro's reply in the app, WhatsApp-or-text choice at sign-up. Not yet: link and rate-card reading, `source_detect` and `rate_card_extract` evals, ID check |
| 4 | **Sourcing + job offer** (flow 07, without photo check) | fake vendors get offers; reply window, reminder, next vendor, price too low and last call all pass with a fake clock; `vendor_classify` eval passes | 3 | ☐ |
| 5 | **Photo check round trip** (flow 07) | golden path 4 passes; `photo_check_faithful` eval passes | 4, 6 | ☐ |
| 6 | **Host intake chat** (flow 02) + `funnel_events` logging from the first intake (flow 09 § Host funnel) | `host_extraction` and `host_next_step` evals pass; resume works; every intake step writes a server-side funnel event with allow-listed fields only | 0 | ☐ |
| 7a | **Pilot vendor price table in `/ops`** (flow 09): founder adds pilot vendors, services and public rate-card prices by hand or CSV import, seeded from the real rate cards collected on vendor calls; no vendor login | every price Mia or the package shows traces to a row in this table; CSV import round-trips; nothing from sample data reaches production | 0 | 🟡 built Dec 1 on `slice-7a-ops-prices` (draft PR, stacked on slice 7). In: founder-only `/ops` sign-in (OPS_EMAILS allow-list + email code, 12 h session), Pros and prices list, add or edit a pro and their prices by hand (the workbook's fields and checks), import the workbook's Vendors and Options tabs as CSV with a preview and all-or-nothing apply (example rows skipped, problems by row), download both tabs back (round-trips; example-party price and what the pro receives worked out), audit row per change, pilot pros approved by a logged founder override. Not yet: photos from the photo links on the package, deleting a pro, an xlsx upload |
| 7 | **Package builder + package screen + save by email** (flow 03), priced from the 7a table | pricing tests pass; package total from code only; `no_invented_numbers` = 100% | 6, 7a | 🟡 demo built Dec 1 on `slice-7-package` (draft PR), from **sample pros** in the local seed (`vendors.sample`, never in production). In: builder per §1.4 (must-haves, firm budget, weight shares, drop with add-back cost, eligibility by area, notice, kid count and quote guard, eggless, activity ranking, cake and gift style, per-gift amount, travel fee, Class A paid direct), package screen with reasons, other choices to swap (new snapshot per change), budget bar, $0 fee line and promise, `INTAKE → PACKAGE_SHOWN` through `transition()`, party progress flags. Not yet: real pros (7a), pro photos, add-on switches, Ask Mia changes, price refresh after 7 days, Email me my package, leave sheet, Hold my date (8) Dec 10 (branch `ops-package-review`): founder review before the parent sees the package (`PACKAGE_REVIEW`, alerts and reminders with quiet hours, `/ops/bookings/:id` to assign / replace / remove with reasons, approve → parent emailed), pro levels and tags per category, builder tie-breaks (target → style → level → fullest → rotation) and busy pros, decision log for Mia |
| 8 | **Hold → approve → confirm → book (manual payment) + My party + money ledger + Host funnel screen** (flows 03, 09) | golden path 3 passes; funnel acceptance criteria in flow 09 pass | 7, 7a (pilot: founder confirms by phone); 4 once the vendor side exists | 🟡 built Dec 2 on `slice-8-booking` (draft PR, stacked on 7a). In: Hold my date (free tap; package locked; founder emailed; "I'll confirm your pros by" +24 h), /ops Bookings (approve and ask the pros, record each pro's yes, pro names with what they get and the commission), pros-confirmed view with per-area pills, Book by (+48 h hold, timer to let it go), Book and pay (venue first if tentative, 20/50/30 on what MastiPop collects, Class A cake note, Zelle and memo, cancellation rules), My party (days to go, payments, Pay your baker, timeline), money ledger rows (record payment with Zelle reference at the amount due; baker received), booking receipt email. Not yet: Zelle details in config (founder to give), pg_cron hookup for the hold timer (R12), host funnel screen, price refresh after 7 days, Ask Mia changes, refunds and cancelling from the host side |
| 9 | **Booked job, change requests, party-week timers, payouts** (flow 08) | every timer fires correctly with a fake clock; Mark paid sends `payout_sent` | 8 | ☐ |
| 10 | **Invites + guest RSVP** (flow 04) | golden path 5 passes; address not in the response before RSVP | 8 | 🟡 built Dec 11 on `slice-10-invites`: link sharing only (WhatsApp, text, share, copy), guest RSVP with adults, kids, allergies or diet and a note, host list with adults and kids apart; not yet: invite-first, Email it for me, reminders |
| 11 | **Pilot hardening**: Sentry, PostHog ad-hoc dashboards, daily review queue, live WhatsApp templates, real numbers behind `SEND_MODE=live` | one fake party end to end with test vendor numbers; founder dry run | 1–10 | ☐ |

## Pilot order (decided Nov 12, 2026)

Host side first; vendors are confirmed by the founder by phone during the pilot (6-week pilot, Nov 16 to Dec 27). Slice numbers stay the same so references in other docs still work; this is the order to build them in:

1. ✅ 0 Foundations · ✅ 1 Waitlist site
2. **6** Host intake chat with Mia + funnel logging
3. **7a** Pilot vendor price table in `/ops` (real rate cards, entered by the founder)
4. **7** Package builder + package screen, priced from 7a only
5. **8** Hold → founder confirms vendors by phone → book, with these pilot changes: on Hold my date, an email goes to mastipopadmin@gmail.com with the package snapshot the host saw; in `/ops` the founder records, per category, the vendor, their public price and the 90% payout, which moves the job to CONFIRMED without any vendor app; plus My party, money ledger and the Host funnel screen. The final price never exceeds the top of the range the host was shown without the host's OK (flow 03)
6. **11 (part)** Before the first real party: Sentry, live email, daily review queue
7. Then the vendor side: **2 → 3 → 4 → 5**, then **9**, **10**, the rest of **11**

Use the founder's real rate cards in 7a for the pilot. Realistic sample vendors are fine for tests and local dev only (seed data), never on mastipop.com.

## Start now (outside approvals take days to weeks)
Step-by-step instructions for each item: `docs/setup-accounts.md` (section numbers in brackets).
- [x] Mac tools: Homebrew, Node 24, pnpm, GitHub CLI signed in (§1), before the first push and slice 0
- [x] Docker Desktop (§2), before slice 0
- [ ] Domain mastipop.com with DNS access, auto-renew and lock (§3)
- [ ] Business email on mastipop.com (§4) ⏳
- [ ] Meta business portfolio + business verification (§5) ⏳ days to 2 weeks
- [ ] Twilio account, number and WhatsApp sender "MastiPop" (§6) ⏳, then submit the utility templates in `message-templates.md`
- [ ] Supabase `mastipop-staging` + `mastipop-prod` (§7), Vercel (§8), Resend with domain verified (§9), PostHog (§10): before slice 1
- [ ] Anthropic API with spend limits (§12): before slice 6 (Mia's host chat)
- [ ] Twilio Verify (§11): before slice 2
- [ ] Sentry (§13): by slice 11
- [ ] Meta developer app review for Instagram/Facebook login (§14): when convenient
- [ ] Lawyer: vendor agreement (non-solicit wording), pilot money flow by Zelle, cake resale (Class B) and Class A direct payment (open question R5)
- [ ] Curated list of ~30 South Bay venues with booking steps or phone (open question R6)
